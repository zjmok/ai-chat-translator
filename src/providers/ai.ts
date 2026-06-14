import type { Translator, TranslateRequest, TranslateResult, Language } from "./types"
import { getAIProviderSettings, type AIProviderSettings, DEFAULT_AI_PROMPT_TEMPLATE } from "../storage/settings"

const LANGUAGE_NAMES: Record<string, string> = {
  zh: "Simplified Chinese",
  "zh-hant": "Traditional Chinese",
  yue: "Cantonese",
  en: "English",
  ja: "Japanese",
  ko: "Korean",
  de: "German",
  fr: "French",
  es: "Spanish",
  ru: "Russian",
  pt: "Portuguese",
  auto: "the detected language",
}

function getApiBase(url: string): string {
  let base = url.replace(/\/+$/, "")
  if (!base.endsWith("/v1")) {
    base += "/v1"
  }
  return base
}

function buildPrompt(template: string, text: string, sourceLanguage: Language, targetLanguage: Language): string {
  const targetLang = LANGUAGE_NAMES[targetLanguage] || targetLanguage
  const sourceLang = LANGUAGE_NAMES[sourceLanguage] || sourceLanguage
  const sourceHint = sourceLanguage !== "auto" ? ` from ${sourceLang}` : ""

  return template
    .replace(/\{\{text\}\}/g, text)
    .replace(/\{\{targetLang\}\}/g, targetLang)
    .replace(/\{\{sourceLang\}\}/g, sourceLang)
    .replace(/\{\{sourceHint\}\}/g, sourceHint)
}

export class AITranslator implements Translator {
  readonly name = "ai"

  isSupported(source: Language, target: Language): boolean {
    if (source === target) return false
    return true
  }

  async translate(req: TranslateRequest): Promise<TranslateResult> {
    const { text, sourceLanguage, targetLanguage } = req
    const settings = await getAIProviderSettings()

    if (!settings.baseUrl || !settings.apiKey || !settings.model) {
      throw new Error("AI provider not configured. Please set Base URL, API Key, and Model.")
    }

    const promptTemplate = settings.promptTemplate || DEFAULT_AI_PROMPT_TEMPLATE
    const userMessage = buildPrompt(promptTemplate, text, sourceLanguage, targetLanguage)

    const apiBase = getApiBase(settings.baseUrl)
    const response = await fetch(`${apiBase}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${settings.apiKey}`,
      },
      body: JSON.stringify({
        model: settings.model,
        messages: [
          { role: "user", content: userMessage },
        ],
      }),
    })

    if (!response.ok) {
      const errorText = await response.text().catch(() => "")
      throw new Error(`AI translation failed: ${response.status} ${response.statusText} ${errorText}`)
    }

    const data = await response.json()
    const translatedText = data.choices?.[0]?.message?.content?.trim()

    if (!translatedText) {
      throw new Error("AI translation returned empty result")
    }

    return {
      translatedText,
      sourceLanguage,
      targetLanguage,
      provider: this.name,
    }
  }
}

export async function fetchAIModels(): Promise<string[]> {
  const settings = await getAIProviderSettings()
  if (!settings.baseUrl || !settings.apiKey) {
    throw new Error("Please set Base URL and API Key first")
  }

  const apiBase = getApiBase(settings.baseUrl)
  const response = await fetch(`${apiBase}/models`, {
    headers: {
      "Authorization": `Bearer ${settings.apiKey}`,
    },
  })

  if (!response.ok) {
    throw new Error(`Failed to fetch models: ${response.status} ${response.statusText}`)
  }

  const data = await response.json()
  return (data.data || []).map((m: { id: string }) => m.id).sort()
}

export async function testAIConnection(): Promise<string> {
  const settings = await getAIProviderSettings()
  if (!settings.baseUrl || !settings.apiKey || !settings.model) {
    throw new Error("Please configure AI provider first")
  }

  const apiBase = getApiBase(settings.baseUrl)
  const response = await fetch(`${apiBase}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${settings.apiKey}`,
    },
    body: JSON.stringify({
      model: settings.model,
      messages: [
        { role: "user", content: "hi" },
      ],
    }),
  })

  if (!response.ok) {
    const errorText = await response.text().catch(() => "")
    throw new Error(`Connection failed: ${response.status} ${errorText}`)
  }

  const data = await response.json()
  return data.choices?.[0]?.message?.content?.trim() || "OK"
}
