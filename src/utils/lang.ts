import type { Language } from "../providers/types"

const LANGUAGE_LABELS: Record<string, string> = {
  zh: "中文",
  "zh-hant": "繁體",
  yue: "粵語",
  en: "EN",
  ja: "日本語",
  ko: "한국어",
  de: "DE",
  fr: "FR",
  es: "ES",
  ru: "RU",
  pt: "PT",
  auto: "Auto",
}

export function getLangLabel(lang: Language): string {
  return LANGUAGE_LABELS[lang] ?? lang.toUpperCase()
}
