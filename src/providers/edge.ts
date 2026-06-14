import type { Translator, TranslateRequest, TranslateResult, Language } from "./types"

const EDGE_TRANSLATE_URL = "https://api.cognitive.microsofttranslator.com/translate"

export class EdgeTranslator implements Translator {
  readonly name = "edge"

  isSupported(source: Language, target: Language): boolean {
    if (source === target) return false
    if (target === "auto") return false
    return true
  }

  async translate(req: TranslateRequest): Promise<TranslateResult> {
    const { text, sourceLanguage, targetLanguage } = req
    const sl = sourceLanguage === "auto" ? "" : sourceLanguage
    const tl = targetLanguage === "auto" ? "en" : targetLanguage

    const params = new URLSearchParams({
      "api-version": "3.0",
      to: tl,
    })

    if (sl) {
      params.set("from", sl)
    }

    const response = await fetch(`${EDGE_TRANSLATE_URL}?${params}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify([{ text }]),
    })

    if (!response.ok) {
      throw new Error(`Edge translation failed: ${response.status} ${response.statusText}`)
    }

    const data = await response.json()

    if (!Array.isArray(data) || !data[0]?.translations?.[0]?.text) {
      throw new Error("Edge translation returned unexpected format")
    }

    const translatedText = data[0].translations[0].text
    const detectedSource = data[0].detectedLanguage?.language || sl || sourceLanguage

    return {
      translatedText,
      sourceLanguage: detectedSource as Language,
      targetLanguage: tl as Language,
      provider: this.name,
    }
  }
}
