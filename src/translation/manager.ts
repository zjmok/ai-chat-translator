import type { TranslatorManager } from "../providers/manager"
import type { Language } from "../providers/types"
import { getCachedTranslation, setCachedTranslation } from "../storage/cache"
import { chunkText } from "../utils"

export class TranslationManager {
  private providerManager: TranslatorManager

  constructor(providerManager: TranslatorManager) {
    this.providerManager = providerManager
  }

  async translateBatch(
    texts: string[],
    target: Language,
    skipCache = false,
  ): Promise<{ translations: string[]; detectedSourceLang?: string }> {
    const results: string[] = []
    let detectedSourceLang: string | undefined

    console.log("[LF] batch-start: n=%d tgt=%s skipCache=%s", texts.length, target, skipCache)

    for (const text of texts) {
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
