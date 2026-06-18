export type Language = "auto" | "zh" | "zh-hant" | "yue" | "ja" | "ko" | "en" | "de" | "fr" | "es" | "ru" | "pt"

/**
 * 支持语言列表的唯一真源（含 "auto"）。
 * popup、playground、utils/lang.ts 共用，避免列表漂移。
 */
export const SUPPORTED_LANGUAGES: Language[] = ["auto", "zh", "zh-hant", "yue", "ja", "ko", "en", "de", "fr", "es", "ru", "pt"]

/**
 * 归一化语言代码用于比较。
 * 例："zh-CN" → "zh"，"zh-TW" → "zh"，"en-US" → "en"
 * "zh-hant" 和 "yue" 原样保留（大小写不敏感）。
 */
export function normalizeLanguage(lang: string): Language {
  const lower = lang.toLowerCase()
  const explicit: string[] = ["zh-hant", "yue"]
  if (explicit.includes(lower)) return lower as Language
  const base = lang.split("-")[0].toLowerCase()
  const supported: Language[] = ["zh", "zh-hant", "yue", "ja", "ko", "en", "de", "fr", "es", "ru", "pt"]
  return supported.includes(base as Language) ? (base as Language) : (lang as Language)
}

export interface TranslateRequest {
  text: string
  targetLanguage: Language
}

export interface TranslateResult {
  translatedText: string
  sourceLanguage?: Language
  targetLanguage: Language
  provider: string
}

export interface Translator {
  readonly name: string
  translate(req: TranslateRequest): Promise<TranslateResult>
  isSupported(target: Language): boolean
}

export interface TranslatorConfig {
  providers: string[]
  fallbackEnabled: boolean
}

/** Provider 专用语言代码映射（如 Google 用 zh-TW，Edge 用 zh-Hans） */
const PROVIDER_LANGUAGE_MAP: Record<string, Record<string, string>> = {
  "google": {
    "zh-hant": "zh-TW",
  },
  edge: {
    "zh": "zh-Hans",
    "zh-hant": "zh-Hant",
  },
}

/** 将内部语言代码转换为 Provider 专用代码 */
export function toProviderLanguage(lang: Language, provider: string): string {
  return PROVIDER_LANGUAGE_MAP[provider]?.[lang] ?? lang
}

/**
 * 获取语言变体分组用于变体感知比较。
 * 同组变体共享分组（如 zh/zh-hant/yue → "zh"）。
 */
export function getLanguageGroup(lang: Language): string {
  const normalized = normalizeLanguage(lang)
  if (normalized === "zh-hant" || normalized === "yue") return "zh"
  return normalized
}
