import type { Translator, TranslateRequest, TranslateResult, Language } from "./types"
import { getUniversalHTTPSettings, type UniversalHTTPSettings } from "../storage/settings"

/**
 * Resolve a dot-notation path from a JSON object.
 * Supports: "data.translation", "choices[0].message.content", "data[0].translatedText"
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

/**
 * Replace template variables: {{text}}, {{sourceLang}}, {{targetLang}}
 */
function replaceTemplateVars(template: string, text: string, sourceLang: string, targetLang: string): string {
  return template
    .replace(/\{\{text\}\}/g, text)
    .replace(/\{\{sourceLang\}\}/g, sourceLang)
    .replace(/\{\{targetLang\}\}/g, targetLang)
}

export class UniversalHTTPTranslator implements Translator {
  readonly name = "universal-http"

  isSupported(source: Language, target: Language): boolean {
    if (source === target) return false
    return true
  }

  async translate(req: TranslateRequest): Promise<TranslateResult> {
    const { text, sourceLanguage, targetLanguage } = req
    const settings = await getUniversalHTTPSettings()

    if (!settings.url) {
      throw new Error("Universal HTTP provider not configured. Please set API URL.")
    }

    // Parse headers
    let headers: Record<string, string> = { "Content-Type": "application/json" }
    try {
      const parsed = JSON.parse(settings.headers)
      if (typeof parsed === "object" && parsed !== null) {
        headers = parsed
      }
    } catch {
      // Use default headers if parse fails
    }

    // Build request
    const fetchOptions: RequestInit = {
      method: settings.method || "POST",
      headers,
    }

    if (settings.method !== "GET") {
      const body = replaceTemplateVars(settings.bodyTemplate, text, sourceLanguage, targetLanguage)
      fetchOptions.body = body
    }

    const url = settings.method === "GET"
      ? `${settings.url}?text=${encodeURIComponent(text)}&source=${encodeURIComponent(sourceLanguage)}&target=${encodeURIComponent(targetLanguage)}`
      : settings.url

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

    return {
      translatedText,
      sourceLanguage,
      targetLanguage,
      provider: this.name,
    }
  }
}

/**
 * Test the Universal HTTP connection with a simple "Hello" text.
 */
export async function testUniversalHTTPConnection(): Promise<string> {
  const settings = await getUniversalHTTPSettings()

  if (!settings.url) {
    throw new Error("请先设置 API URL")
  }

  const translator = new UniversalHTTPTranslator()
  const result = await translator.translate({
    text: "Hello",
    sourceLanguage: "en" as Language,
    targetLanguage: "zh" as Language,
  })

  return result.translatedText
}
