import type { TranslatorManager } from "../providers/manager"
import type { Language } from "../providers/types"
import { getCachedTranslation, setCachedTranslation } from "../storage/cache"
import { chunkText } from "../utils"

/**
 * 翻译管理器：负责逐段翻译 + 缓存 + 长文本分片。
 *
 * 核心原则：
 * - 每段独立翻译、独立缓存，避免 __LF_SEP__ 拼接/拆分模式
 * - 长文本按段落/句子切分后逐片翻译，再以空行拼接还原
 * - 缓存 key 由 (text, target, provider) 决定，命中则跳过翻译
 */
export class TranslationManager {
  private providerManager: TranslatorManager

  constructor(providerManager: TranslatorManager) {
    this.providerManager = providerManager
  }

  /**
   * 批量翻译多段文本。
   *
   * @param texts 待翻译的文本数组（每项为独立段落）
   * @param target 目标语言
   * @param skipCache 是否跳过缓存读写（如用户主动重试时）
   * @returns translations 与检测到的源语言（取最后命中的）
   *
   * 流程：每段 → 查缓存 → 未命中则 chunkText 分片 → 逐片调用 Provider → 拼接 → 写缓存
   */
  async translateBatch(
    texts: string[],
    target: Language,
    skipCache = false,
  ): Promise<{ translations: string[]; detectedSourceLang?: string }> {
    const results: string[] = []
    let detectedSourceLang: string | undefined

    console.log("[LF] batch-start: n=%d tgt=%s skipCache=%s", texts.length, target, skipCache)

    for (const text of texts) {
      // 缓存 key 中的 provider 取首个可用引擎，保证同一文本命中同一 key
      const cacheProvider = this.providerManager.getAvailableProviders()[0]

      if (!skipCache) {
        const cached = await getCachedTranslation(text, target, cacheProvider)
        if (cached) {
          console.log("[LF] batch-cache-hit: text=%s result=%s", text.substring(0, 100), cached.translatedText.substring(0, 100))
          results.push(cached.translatedText)
          continue
        }
      }

      console.log("[LF] batch-segment: text=%s", text.substring(0, 200))

      // 长文本分片：按段落/句子切分，避免单次请求超限
      const chunks = chunkText(text)
      const translatedChunks: string[] = []

      for (const chunk of chunks) {
        console.log("[LF] batch-chunk: text=%s", chunk.substring(0, 150))
        const result = await this.providerManager.translate({
          text: chunk,
          targetLanguage: target,
        })
        if (result.sourceLanguage) detectedSourceLang = result.sourceLanguage
        console.log("[LF] batch-chunk-done: detected=%s result=%s", result.sourceLanguage ?? "?", result.translatedText.substring(0, 150))
        translatedChunks.push(result.translatedText)
      }

      // 分片译文以空行拼接还原为段落译文
      const translated = translatedChunks.join("\n\n")
      console.log("[LF] batch-segment-done: result=%s", translated.substring(0, 200))

      if (!skipCache) {
        await setCachedTranslation({
          originalText: text,
          translatedText: translated,
          targetLanguage: target,
          provider: cacheProvider,
        })
      }

      results.push(translated)
    }

    console.log("[LF] batch-done: n=%d detected=%s", results.length, detectedSourceLang ?? "?")
    return { translations: results, detectedSourceLang }
  }
}
