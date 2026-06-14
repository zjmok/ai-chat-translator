import { Storage } from "@plasmohq/storage"
import type { Language } from "../providers/types"

const storage = new Storage()

export type TranslationMode = "auto" | "semi-auto" | "off"
export type DisplayMode = "compact" | "expanded" | "bilingual"

export interface AppSettings {
  translationMode: TranslationMode
  displayMode: DisplayMode
  nativeLanguage: Language    // 用户母语（输入时从此语言翻译，输出时翻译到此语言）
  siteLanguage: Language      // 网站语言（输入时翻译到此语言，输出时从此语言翻译）
  provider: string
  fallbackEnabled: boolean
}

const SETTINGS_KEY = "app-settings"

const DEFAULT_SETTINGS: AppSettings = {
  translationMode: "auto",
  displayMode: "compact",
  nativeLanguage: "zh",
  siteLanguage: "en",
  provider: "google-free",
  fallbackEnabled: true,
}

export async function getSettings(): Promise<AppSettings> {
  const settings = await storage.get(SETTINGS_KEY)
  if (!settings) return { ...DEFAULT_SETTINGS }
  return { ...DEFAULT_SETTINGS, ...settings }
}

export async function saveSettings(settings: Partial<AppSettings>): Promise<void> {
  const current = await getSettings()
  const updated = { ...current, ...settings }
  await storage.set(SETTINGS_KEY, updated)
}

export async function resetSettings(): Promise<void> {
  await storage.set(SETTINGS_KEY, DEFAULT_SETTINGS)
}
