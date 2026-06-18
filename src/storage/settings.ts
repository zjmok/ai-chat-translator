import { Storage } from "@plasmohq/storage"
import type { Language } from "../providers/types"
import type { UILanguage } from "../i18n"
import { getDefaultUILanguage } from "../i18n"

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
  nativeLanguage: Language
  siteLanguage: Language
  provider: string
  fallbackEnabled: boolean
  translateVariants: boolean
  theme: ThemeMode
  takeOverSiteTheme: boolean
  playgroundEnabled: boolean
  playgroundExcludedSites: string[]
  playgroundTargetLang: Language
  uiLanguage: UILanguage
}

const SETTINGS_KEY = "app-settings"
const AI_SETTINGS_KEY = "openai-api-settings"
const UNIVERSAL_HTTP_SETTINGS_KEY = "universal-http-settings"

export const DEFAULT_AI_PROMPT_TEMPLATE = `Translate the following text to {{targetLang}}. Only output the translation, no explanation.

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
  playgroundEnabled: false,
  playgroundExcludedSites: [],
  playgroundTargetLang: "en",
  uiLanguage: getDefaultUILanguage(),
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
