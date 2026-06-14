export type Language = "auto" | "zh" | "en" | "ja" | "ko" | "de" | "fr" | "es" | "ru" | "pt"

/**
 * Normalize language code for comparison.
 * e.g. "zh-CN" → "zh", "zh-TW" → "zh", "en-US" → "en"
 */
export function normalizeLanguage(lang: string): Language {
  const base = lang.split("-")[0].toLowerCase()
  const supported: Language[] = ["zh", "en", "ja", "ko", "de", "fr", "es", "ru", "pt"]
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
