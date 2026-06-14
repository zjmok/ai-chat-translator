import type { Translator, TranslateRequest, TranslateResult, Language } from "./types"
import { toProviderLanguage } from "./types"

const GOOGLE_TRANSLATE_URL = "https://translate.googleapis.com/translate_a/single"

export class GoogleFreeTranslator implements Translator {
  readonly name = "google-free"

  isSupported(target: Language): boolean {
    return target !== "auto"
  }

  async translate(req: TranslateRequest): Promise<TranslateResult> {
    const { text, targetLanguage } = req
    const sl = "auto"
    const tl = targetLanguage === "auto" ? "en" : toProviderLanguage(targetLanguage, this.name)

    const params = new URLSearchParams({
      client: "gtx",
      sl,
      tl,
      dt: "t",
      q: text,
    })

    console.log("[LF] google-request: sl=%s tl=%s text=%s", sl, tl, text.substring(0, 200))
    const response = await fetch(`${GOOGLE_TRANSLATE_URL}?${params}`)

    if (!response.ok) {
      throw new Error(`Google translation failed: ${response.status} ${response.statusText}`)
    }

    const data = await response.json()

    let translatedText = ""
    if (Array.isArray(data)) {
      for (const segment of data[0]) {
        if (Array.isArray(segment) && typeof segment[0] === "string") {
          translatedText += segment[0]
        }
      }
    }

    if (!translatedText) {
      throw new Error("Google translation returned empty result")
    }

    const detectedSource = (data[2] as string) || sl
    console.log("[LF] google-response: detected=%s text=%s", detectedSource, translatedText.substring(0, 200))

    return {
      translatedText,
      sourceLanguage: detectedSource as Language,
      targetLanguage: tl as Language,
      provider: this.name,
    }
  }
}
