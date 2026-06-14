import type { Translator, TranslateRequest, TranslateResult, Language } from "./types"
import { toProviderLanguage } from "./types"

const AUTH_URL = "https://edge.microsoft.com/translate/auth"
const TRANSLATE_URL = "https://api-edge.cognitive.microsofttranslator.com/translate"

let cachedToken: string | null = null
let tokenExpiry = 0

async function getToken(): Promise<string> {
  if (cachedToken && Date.now() < tokenExpiry) {
    return cachedToken
  }

  const response = await fetch(AUTH_URL)
  if (!response.ok) {
    throw new Error(`Edge auth failed: ${response.status}`)
  }

  cachedToken = (await response.text()).trim()
  tokenExpiry = Date.now() + 5 * 60 * 1000
  return cachedToken
}

export class EdgeTranslator implements Translator {
  readonly name = "edge"

  isSupported(source: Language, target: Language): boolean {
    if (source === target) return false
    if (target === "auto") return false
    return true
  }

  async translate(req: TranslateRequest): Promise<TranslateResult> {
    const { text, sourceLanguage, targetLanguage } = req
    const sl = sourceLanguage === "auto" ? "" : toProviderLanguage(sourceLanguage, this.name)
    const tl = targetLanguage === "auto" ? "en" : toProviderLanguage(targetLanguage, this.name)

    const token = await getToken()

    const params = new URLSearchParams({
      "api-version": "3.0",
      to: tl,
    })

    if (sl) {
      params.set("from", sl)
    }

    const response = await fetch(`${TRANSLATE_URL}?${params}`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([{ text }]),
    })

    if (!response.ok) {
      cachedToken = null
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
