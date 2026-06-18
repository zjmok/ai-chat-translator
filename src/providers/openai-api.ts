import type { Translator, TranslateRequest, TranslateResult, Language } from "./types"
import { getAIProviderSettings, type AIProviderSettings, DEFAULT_AI_PROMPT_TEMPLATE } from "../storage/settings"

/** 内部语言代码到英文名称映射（用于 prompt 中描述目标语言） */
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
}

/** 规范化 API base URL：去除尾部斜杠，确保以 /v1 结尾 */
function getApiBase(url: string): string {
  let base = url.replace(/\/+$/, "")
  if (!base.endsWith("/v1")) {
    base += "/v1"
  }
  return base
}

/** 用模板构建 prompt，替换 {{text}}/{{targetLang}} 等占位符 */
function buildPrompt(template: string, text: string, targetLanguage: Language): string {
  const targetLang = LANGUAGE_NAMES[targetLanguage] || targetLanguage

  return template
    .replace(/\{\{text\}\}/g, text)
    .replace(/\{\{targetLang\}\}/g, targetLang)
    .replace(/\{\{sourceLang\}\}/g, "")
    .replace(/\{\{sourceHint\}\}/g, "")
}

/**
 * OpenAI 兼容 API 翻译 Provider。
 * 适配 OpenAI/Gemini/Ollama 等兼容 /v1/chat/completions 的服务，
 * 支持自定义 prompt 模板。
 */
export class OpenAIApiTranslator implements Translator {
  readonly name = "openai-api"

  isSupported(target: Language): boolean {
    return true
  }

  async translate(req: TranslateRequest): Promise<TranslateResult> {
    const { text, targetLanguage } = req
    const settings = await getAIProviderSettings()

    if (!settings.baseUrl || !settings.apiKey || !settings.model) {
      throw new Error("AI provider not configured. Please set Base URL, API Key, and Model.")
    }

    const promptTemplate = settings.promptTemplate || DEFAULT_AI_PROMPT_TEMPLATE
    const userMessage = buildPrompt(promptTemplate, text, targetLanguage)

    console.log("[LF] ai-request: model=%s tgt=%s text=%s", settings.model, targetLanguage, text.substring(0, 200))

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

    console.log("[LF] ai-response: text=%s", translatedText.substring(0, 200))

    return {
      translatedText,
      targetLanguage,
      provider: this.name,
    }
  }
}

/** 拉取可用模型列表（用于 popup 中模型下拉框） */
export async function fetchOpenAIApiModels(): Promise<string[]> {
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

/** 测试 API 连接（发送 "hi" 验证配置是否可用） */
export async function testOpenAIApiConnection(): Promise<string> {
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
