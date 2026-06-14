import type { Translator, TranslateRequest, TranslateResult, Language } from "./types"
import { toProviderLanguage } from "./types"

const GOOGLE_TRANSLATE_URL = "https://translate.googleapis.com/translate_a/single"

export class GoogleFreeTranslator implements Translator {
  readonly name = "google-free"

  isSupported(source: Language, target: Language): boolean {
    if (source === target) return false
    if (source === "auto" || target === "auto") return true
    return true
  }

  async translate(req: TranslateRequest): Promise<TranslateResult> {
    const { text, sourceLanguage, targetLanguage } = req
    const sl = sourceLanguage === "auto" ? "auto" : toProviderLanguage(sourceLanguage, this.name)
    const tl = targetLanguage === "auto" ? "en" : toProviderLanguage(targetLanguage, this.name)

    const params = new URLSearchParams({
      client: "gtx",
      sl,
      tl,
      dt: "t",
      q: text,
    })

    const response = await fetch(`${GOOGLE_TRANSLATE_URL}?${params}`)

    if (!response.ok) {
      throw new Error(`Google Free translation failed: ${response.status} ${response.statusText}`)
    }

    const data = await response.json()

    // Google returns array of arrays: [[translatedSegment, originalSegment, ...], ...]
    let translatedText = ""
    if (Array.isArray(data)) {
      for (const segment of data[0]) {
        if (Array.isArray(segment) && typeof segment[0] === "string") {
          translatedText += segment[0]
        }
      }
    }

    if (!translatedText) {
      throw new Error("Google Free translation returned empty result")
    }

    // Detect actual source language from response
    const detectedSource = (data[2] as string) || sl

    return {
      translatedText,
      sourceLanguage: detectedSource as Language,
      targetLanguage: tl as Language,
      provider: this.name,
    }
  }
}
