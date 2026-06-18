import type { Translator, TranslateRequest, TranslateResult, Language } from "./types"
import { toProviderLanguage } from "./types"

/** Google 翻译非官方 API 端点（无需认证，但可能不稳定） */
const GOOGLE_TRANSLATE_URL = "https://translate.googleapis.com/translate_a/single"

/**
 * Google 翻译 Provider。
 * 使用 translate.googleapis.com 非官方接口，无需认证。
 */
export class GoogleTranslator implements Translator {
  readonly name = "google"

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

    // Google 返回嵌套数组：data[0] 是翻译段数组，每段 [0] 为译文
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

    // data[2] 为检测到的源语言代码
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
