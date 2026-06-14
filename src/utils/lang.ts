import type { Language } from "../providers/types"

const LANGUAGE_LABELS: Record<string, string> = {
  zh: "简体中文",
  "zh-hant": "繁體中文",
  yue: "粵語 (HK)",
  en: "English",
  ja: "日本語",
  ko: "한국어",
  de: "Deutsch",
  fr: "Français",
  es: "Español",
  ru: "Русский",
  pt: "Português",
  auto: "自动检测",
}

export function getLangLabel(lang: Language): string {
  return LANGUAGE_LABELS[lang] ?? lang.toUpperCase()
}
