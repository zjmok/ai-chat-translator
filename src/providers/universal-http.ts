import type { Translator, TranslateRequest, TranslateResult, Language } from "./types"
import { getUniversalHTTPSettings, type UniversalHTTPSettings } from "../storage/settings"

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

function replaceTemplateVars(template: string, text: string, targetLang: string): string {
  return template
    .replace(/\{\{text\}\}/g, text)
    .replace(/\{\{sourceLang\}\}/g, "auto")
    .replace(/\{\{targetLang\}\}/g, targetLang)
}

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
