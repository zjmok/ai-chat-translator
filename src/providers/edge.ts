import type { Translator, TranslateRequest, TranslateResult, Language } from "./types"
import { toProviderLanguage } from "./types"

/** Edge 翻译 auth token 获取端点 */
const AUTH_URL = "https://edge.microsoft.com/translate/auth"
/** Edge 翻译 API 端点 */
const TRANSLATE_URL = "https://api-edge.cognitive.microsofttranslator.com/translate"

/**
 * Edge 翻译 auth token 管理器（带缓存和过期）。
 * 封装为类，每个 EdgeTranslator 实例独立持有 token 状态（便于测试和重置）。
 */
class EdgeTokenManager {
  private cachedToken: string | null = null
  private tokenExpiry = 0

  async getToken(): Promise<string> {
    // 命中缓存直接返回
    if (this.cachedToken && Date.now() < this.tokenExpiry) {
      return this.cachedToken
    }

    const response = await fetch(AUTH_URL)
    if (!response.ok) {
      throw new Error(`Edge auth failed: ${response.status}`)
    }

    this.cachedToken = (await response.text()).trim()
    // Edge token 有效期约 10 分钟，缓存 5 分钟保守使用
    this.tokenExpiry = Date.now() + 5 * 60 * 1000
    return this.cachedToken
  }

  /** 失效缓存，强制下次重新获取 */
  invalidate(): void {
    this.cachedToken = null
    this.tokenExpiry = 0
  }
}

/**
 * Edge 翻译 Provider。
 * 使用微软 Edge 翻译 API，自动获取并缓存 auth token，支持语言检测。
 */
export class EdgeTranslator implements Translator {
  readonly name = "edge"
  private tokenManager = new EdgeTokenManager()

  isSupported(target: Language): boolean {
    return target !== "auto"
  }

  async translate(req: TranslateRequest): Promise<TranslateResult> {
    const { text, targetLanguage } = req
    const sl = ""
    const tl = targetLanguage === "auto" ? "en" : toProviderLanguage(targetLanguage, this.name)

    const token = await this.tokenManager.getToken()

    const params = new URLSearchParams({
      "api-version": "3.0",
      to: tl,
    })

    if (sl) {
      params.set("from", sl)
    }

    console.log("[LF] edge-request: tl=%s text=%s", tl, text.substring(0, 200))

    const response = await fetch(`${TRANSLATE_URL}?${params}`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify([{ text }]),
    })

    if (!response.ok) {
      // 翻译失败时失效 token，下次重新获取
      this.tokenManager.invalidate()
      throw new Error(`Edge translation failed: ${response.status} ${response.statusText}`)
    }

    const data = await response.json()

    if (!Array.isArray(data) || !data[0]?.translations?.[0]?.text) {
      throw new Error("Edge translation returned unexpected format")
    }

    const translatedText = data[0].translations[0].text
    const detectedSource = data[0].detectedLanguage?.language
    console.log("[LF] edge-response: detected=%s text=%s", detectedSource ?? "?", translatedText.substring(0, 200))

    return {
      translatedText,
      sourceLanguage: detectedSource as Language | undefined,
      targetLanguage: tl as Language,
      provider: this.name,
    }
  }
}

