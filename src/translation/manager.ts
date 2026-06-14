import type { TranslatorManager } from "../providers/manager"
import type { Language } from "../providers/types"
import { getCachedTranslation, setCachedTranslation } from "../storage/cache"
import { chunkText } from "../utils"

/**
 * Unified translation entry point.
 * Handles cache → chunk → provider → cache write for each text segment.
 * Eliminates __LF_SEP__ join/split pattern by translating segments individually.
 */
export class TranslationManager {
  private providerManager: TranslatorManager

  constructor(providerManager: TranslatorManager) {
    this.providerManager = providerManager
  }

  /**
   * Translate multiple text segments individually.
   * Each segment is cached and translated independently.
   * Returns translations in the same order as input.
   */
  async translateBatch(
    texts: string[],
    source: string,
    target: string,
    skipCache = false,
  ): Promise<{ translations: string[]; detectedSourceLang: string }> {
    const results: string[] = []
    let detectedSourceLang = source

    for (const text of texts) {
      const cacheProvider = this.providerManager.getAvailableProviders()[0]

      // 1. Check cache (per segment)
      if (!skipCache) {
        const cached = await getCachedTranslation(text, source, target, cacheProvider)
        if (cached) {
          results.push(cached.translatedText)
          detectedSourceLang = cached.sourceLanguage
          continue
        }
      }

      // 2. Chunk + translate
      const chunks = chunkText(text)
      const translatedChunks: string[] = []

      for (const chunk of chunks) {
        const result = await this.providerManager.translate({
          text: chunk,
          sourceLanguage: source,
          targetLanguage: target,
        })
        detectedSourceLang = result.sourceLanguage
        translatedChunks.push(result.translatedText)
      }

      const translated = translatedChunks.join("\n\n")

      // 3. Cache the full segment (use same source key as lookup for cache hit)
      if (!skipCache) {
        await setCachedTranslation({
          originalText: text,
          translatedText: translated,
          sourceLanguage: source,
          targetLanguage: target,
          provider: cacheProvider,
        })
      }

      results.push(translated)
    }

    return { translations: results, detectedSourceLang }
  }
}
