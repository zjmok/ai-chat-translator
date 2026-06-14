import { Storage } from "@plasmohq/storage"
import type { Language } from "../providers/types"

function getDefaultNativeLanguage(): Language {
  const lang = navigator.language || "zh"
  const base = lang.split("-")[0].toLowerCase()
  const supported: Language[] = ["zh", "en", "ja", "ko", "de", "fr", "es", "ru", "pt"]
  return supported.includes(base as Language) ? (base as Language) : "zh"
}

export const storage = new Storage()

export type TranslationMode = "auto" | "semi-auto" | "off"
export type ThemeMode = "system" | "light" | "dark"

export interface AIProviderSettings {
  baseUrl: string
  apiKey: string
  model: string
  promptTemplate: string
}

export interface UniversalHTTPSettings {
  url: string
  method: string
  headers: string
  bodyTemplate: string
  responsePath: string
}

export interface AppSettings {
  translationMode: TranslationMode
  nativeLanguage: Language    // 用户母语（输入时从此语言翻译，输出时翻译到此语言）
  siteLanguage: Language      // 网站语言（输入时翻译到此语言，输出时从此语言翻译）
  provider: string
  fallbackEnabled: boolean
  translateVariants: boolean  // 是否翻译同一语言变体（简体/繁体/粤语）
  theme: ThemeMode            // 主题模式：跟随系统/浅色/深色
  takeOverSiteTheme: boolean  // 接管网站主题（切换主题时同步更改网站主题）
}

const SETTINGS_KEY = "app-settings"
const AI_SETTINGS_KEY = "ai-provider-settings"
const UNIVERSAL_HTTP_SETTINGS_KEY = "universal-http-settings"

export const DEFAULT_AI_PROMPT_TEMPLATE = `Translate the following text{{sourceHint}} to {{targetLang}}. Only output the translation, no explanation.

{{text}}`

const DEFAULT_SETTINGS: AppSettings = {
  translationMode: "auto",
  nativeLanguage: "zh",
  siteLanguage: "en",
  provider: "edge",
  fallbackEnabled: true,
  translateVariants: false,
  theme: "system",
  takeOverSiteTheme: true,
}

const DEFAULT_AI_SETTINGS: AIProviderSettings = {
  baseUrl: "",
  apiKey: "",
  model: "",
  promptTemplate: DEFAULT_AI_PROMPT_TEMPLATE,
}

export const DEFAULT_UNIVERSAL_HTTP_SETTINGS: UniversalHTTPSettings = {
  url: "",
  method: "POST",
  headers: "{\n  \"Content-Type\": \"application/json\"\n}",
  bodyTemplate: "{\n  \"text\": \"{{text}}\",\n  \"source\": \"{{sourceLang}}\",\n  \"target\": \"{{targetLang}}\"\n}",
  responsePath: "data.translation",
}

export async function getSettings(): Promise<AppSettings> {
  const settings = await storage.get(SETTINGS_KEY)
  if (!settings) return { ...DEFAULT_SETTINGS, nativeLanguage: getDefaultNativeLanguage() }
  return { ...DEFAULT_SETTINGS, ...settings }
}

export async function saveSettings(settings: Partial<AppSettings>): Promise<void> {
  const current = await getSettings()
  const updated = { ...current, ...settings }
  await storage.set(SETTINGS_KEY, updated)
}

export async function getAIProviderSettings(): Promise<AIProviderSettings> {
  const settings = await storage.get(AI_SETTINGS_KEY)
  if (!settings) return { ...DEFAULT_AI_SETTINGS }
  return { ...DEFAULT_AI_SETTINGS, ...settings }
}

export async function saveAIProviderSettings(settings: Partial<AIProviderSettings>): Promise<void> {
  const current = await getAIProviderSettings()
  const updated = { ...current, ...settings }
  await storage.set(AI_SETTINGS_KEY, updated)
}

export async function resetSettings(): Promise<void> {
  await storage.set(SETTINGS_KEY, DEFAULT_SETTINGS)
}

export async function getUniversalHTTPSettings(): Promise<UniversalHTTPSettings> {
  const settings = await storage.get(UNIVERSAL_HTTP_SETTINGS_KEY)
  if (!settings) return { ...DEFAULT_UNIVERSAL_HTTP_SETTINGS }
  return { ...DEFAULT_UNIVERSAL_HTTP_SETTINGS, ...settings }
}

export async function saveUniversalHTTPSettings(settings: Partial<UniversalHTTPSettings>): Promise<void> {
  const current = await getUniversalHTTPSettings()
  const updated = { ...current, ...settings }
  await storage.set(UNIVERSAL_HTTP_SETTINGS_KEY, updated)
}
