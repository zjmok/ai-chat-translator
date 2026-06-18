import type { Language } from "../providers/types"
import type { UILanguage } from "../i18n"
import { t, getDefaultUILanguage } from "../i18n"

/** 语言代码到本地化标签映射（用于 UI 显示） */
const LANGUAGE_LABELS: Record<string, string> = {
  zh: "简体中文",
  "zh-hans": "简体中文",
  "zh-cn": "简体中文",
  "zh-hant": "繁體中文",
  "zh-tw": "繁體中文",
  "zh-hk": "繁體中文",
  yue: "粵語 (HK)",
  en: "English",
  ja: "日本語",
  ko: "한국어",
  de: "Deutsch",
  fr: "Français",
  es: "Español",
  ru: "Русский",
  pt: "Português",
}

/** 获取语言代码对应的本地化标签，未知则返回大写代码 */
export function getLangLabel(lang: Language, uiLanguage?: UILanguage): string {
  if (lang === "auto") return t("lang.auto", uiLanguage ?? getDefaultUILanguage())
  const lower = lang.toLowerCase()
  return LANGUAGE_LABELS[lower] ?? lang.toUpperCase()
}
