export type Language = "auto" | "zh" | "zh-hant" | "yue" | "en" | "ja" | "ko" | "de" | "fr" | "es" | "ru" | "pt"

/**
 * Normalize language code for comparison.
 * e.g. "zh-CN" → "zh", "zh-TW" → "zh", "en-US" → "en"
 * "zh-hant" and "yue" are preserved as-is (case-insensitive).
 */
export function normalizeLanguage(lang: string): Language {
  const lower = lang.toLowerCase()
  const explicit: string[] = ["zh-hant", "yue"]
  if (explicit.includes(lower)) return lower as Language
  const base = lang.split("-")[0].toLowerCase()
  const supported: Language[] = ["zh", "zh-hant", "yue", "en", "ja", "ko", "de", "fr", "es", "ru", "pt"]
  return supported.includes(base as Language) ? (base as Language) : (lang as Language)
}

export interface TranslateRequest {
  text: string
  sourceLanguage: Language
  targetLanguage: Language
}

export interface TranslateResult {
  translatedText: string
  sourceLanguage: Language
  targetLanguage: Language
  provider: string
}

export interface Translator {
  readonly name: string
  translate(req: TranslateRequest): Promise<TranslateResult>
  isSupported(source: Language, target: Language): boolean
}

export interface TranslatorConfig {
  providers: string[]
  fallbackEnabled: boolean
}

const PROVIDER_LANGUAGE_MAP: Record<string, Record<string, string>> = {
  "google-free": {
    "zh-hant": "zh-TW",
  },
  edge: {
    "zh": "zh-Hans",
    "zh-hant": "zh-Hant",
  },
}

export function toProviderLanguage(lang: Language, provider: string): string {
  return PROVIDER_LANGUAGE_MAP[provider]?.[lang] ?? lang
}

/**
 * Get the language group for variant-aware comparison.
 * Variants share the same group (e.g. zh/zh-hant/yue → "zh").
 */
export function getLanguageGroup(lang: Language): string {
  const normalized = normalizeLanguage(lang)
  if (normalized === "zh-hant" || normalized === "yue") return "zh"
  return normalized
}
