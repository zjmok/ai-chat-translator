import type { Translator, TranslateRequest, TranslateResult, Language } from "./types"
import { getUniversalHTTPSettings, type UniversalHTTPSettings } from "../storage/settings"

/**
 * 按点路径从对象中取值。
 * 支持 `a.b.c` 和 `a[0].b` 形式。
 * 用于从翻译 API 响应中按 responsePath 提取译文。
 */
function resolvePath(obj: any, path: string): string | null {
  const segments = path.replace(/\[(\d+)\]/g, ".$1").split(".")
  let current = obj
  for (const seg of segments) {
    if (current == null) return null
    current = current[seg]
  }
  if (typeof current === "string") return current
  if (current != null) return String(current)
  return null
}

/** 替换 body 模板中的 {{text}}/{{sourceLang}}/{{targetLang}} 占位符 */
function replaceTemplateVars(template: string, text: string, targetLang: string): string {
  return template
    .replace(/\{\{text\}\}/g, text)
    .replace(/\{\{sourceLang\}\}/g, "auto")
    .replace(/\{\{targetLang\}\}/g, targetLang)
}

/**
 * 通用 HTTP 翻译 Provider。
 * 适配任意 HTTP 翻译 API，可配置 URL/Method/Headers/Body/ResponsePath。
 * responsePath 配置对用户有一定理解门槛。
 */
export class UniversalHTTPTranslator implements Translator {
  readonly name = "universal-http"

  isSupported(target: Language): boolean {
    return true
  }

  async translate(req: TranslateRequest): Promise<TranslateResult> {
    const { text, targetLanguage } = req
    const settings = await getUniversalHTTPSettings()

    if (!settings.url) {
      throw new Error("Universal HTTP provider not configured. Please set API URL.")
    }

    // 解析 headers JSON，失败则用默认 Content-Type
    let headers: Record<string, string> = { "Content-Type": "application/json" }
    try {
      const parsed = JSON.parse(settings.headers)
      if (typeof parsed === "object" && parsed !== null) {
        headers = parsed
      }
    } catch {
    }

    const fetchOptions: RequestInit = {
      method: settings.method || "POST",
      headers,
    }

    if (settings.method !== "GET") {
      const body = replaceTemplateVars(settings.bodyTemplate, text, targetLanguage)
      fetchOptions.body = body
    }

    // GET 方法：参数拼接到 URL
    const url = settings.method === "GET"
      ? `${settings.url}?text=${encodeURIComponent(text)}&source=auto&target=${encodeURIComponent(targetLanguage)}`
      : settings.url

    console.log("[LF] universal-request: method=%s tgt=%s text=%s", settings.method, targetLanguage, text.substring(0, 200))

    const response = await fetch(url, fetchOptions)

    if (!response.ok) {
      const errorText = await response.text().catch(() => "")
      throw new Error(`Universal HTTP translation failed: ${response.status} ${response.statusText} ${errorText}`)
    }

    const data = await response.json()
    const translatedText = resolvePath(data, settings.responsePath)?.trim()

    if (!translatedText) {
      throw new Error(`Universal HTTP: response path "${settings.responsePath}" returned empty result`)
    }

    console.log("[LF] universal-response: text=%s", translatedText.substring(0, 200))

    return {
      translatedText,
      targetLanguage,
      provider: this.name,
    }
  }
}

/** 测试通用 HTTP 连接（翻译 "Hello" 到中文验证配置） */
export async function testUniversalHTTPConnection(): Promise<string> {
  const settings = await getUniversalHTTPSettings()

  if (!settings.url) {
    throw new Error("请先设置 API URL")
  }

  const translator = new UniversalHTTPTranslator()
  const result = await translator.translate({
    text: "Hello",
    targetLanguage: "zh" as Language,
  })

  return result.translatedText
}
