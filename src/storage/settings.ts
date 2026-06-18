import { Storage } from "@plasmohq/storage"
import type { Language } from "../providers/types"
import type { UILanguage } from "../i18n"
import { getDefaultUILanguage } from "../i18n"

/**
 * 根据浏览器语言推断用户母语。
 * 取 navigator.language 的主标签（如 "zh-CN" → "zh"），
 * 若不在支持列表内则回退到 "zh"。
 */
function getDefaultNativeLanguage(): Language {
  const lang = navigator.language || "zh"
  const base = lang.split("-")[0].toLowerCase()
  const supported: Language[] = ["zh", "en", "ja", "ko", "de", "fr", "es", "ru", "pt"]
  return supported.includes(base as Language) ? (base as Language) : "zh"
}

// @plasmohq/storage 实例：封装 chrome.storage 的 Promise 化 API
export const storage = new Storage()

export type TranslationMode = "auto" | "semi-auto" | "off"
export type ThemeMode = "system" | "light" | "dark"

/** OpenAI 兼容 API（OpenAI / Gemini / Ollama 等）的连接配置 */
export interface AIProviderSettings {
  baseUrl: string
  apiKey: string
  model: string
  promptTemplate: string
}

/** 通用 HTTP 翻译服务的配置（可适配任意自定义翻译 API） */
export interface UniversalHTTPSettings {
  url: string
  method: string
  headers: string
  bodyTemplate: string
  responsePath: string
}

/** 应用主设置：持久化在 chrome.storage 中 */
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

// chrome.storage 中的 key
const SETTINGS_KEY = "app-settings"
const AI_SETTINGS_KEY = "openai-api-settings"
const UNIVERSAL_HTTP_SETTINGS_KEY = "universal-http-settings"

/** OpenAI Provider 默认 prompt 模板，使用 {{targetLang}} / {{text}} 占位符 */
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

/** 通用 HTTP Provider 默认配置：POST JSON，从 data.translation 取译文 */
export const DEFAULT_UNIVERSAL_HTTP_SETTINGS: UniversalHTTPSettings = {
  url: "",
  method: "POST",
  headers: "{\n  \"Content-Type\": \"application/json\"\n}",
  bodyTemplate: "{\n  \"text\": \"{{text}}\",\n  \"source\": \"{{sourceLang}}\",\n  \"target\": \"{{targetLang}}\"\n}",
  responsePath: "data.translation",
}

/**
 * 读取应用设置。
 * 合并默认值，确保新增字段在旧数据缺失时也有合理默认。
 */
export async function getSettings(): Promise<AppSettings> {
  const settings = await storage.get<AppSettings>(SETTINGS_KEY)
  if (!settings) return { ...DEFAULT_SETTINGS, nativeLanguage: getDefaultNativeLanguage() }
  return { ...DEFAULT_SETTINGS, ...settings }
}

/** 保存应用设置（部分更新，自动合并当前值）。 */
export async function saveSettings(settings: Partial<AppSettings>): Promise<void> {
  const current = await getSettings()
  const updated = { ...current, ...settings }
  await storage.set(SETTINGS_KEY, updated)
}

/** 读取 OpenAI Provider 配置。 */
export async function getAIProviderSettings(): Promise<AIProviderSettings> {
  const settings = await storage.get<AIProviderSettings>(AI_SETTINGS_KEY)
  if (!settings) return { ...DEFAULT_AI_SETTINGS }
  return { ...DEFAULT_AI_SETTINGS, ...settings }
}

/** 保存 OpenAI Provider 配置（部分更新）。 */
export async function saveAIProviderSettings(settings: Partial<AIProviderSettings>): Promise<void> {
  const current = await getAIProviderSettings()
  const updated = { ...current, ...settings }
  await storage.set(AI_SETTINGS_KEY, updated)
}

/** 重置应用设置为默认值（保留以备将来使用，例如设置页"恢复默认"按钮）。 */
export async function resetSettings(): Promise<void> {
  await storage.set(SETTINGS_KEY, DEFAULT_SETTINGS)
}

/** 读取通用 HTTP Provider 配置。 */
export async function getUniversalHTTPSettings(): Promise<UniversalHTTPSettings> {
  const settings = await storage.get<UniversalHTTPSettings>(UNIVERSAL_HTTP_SETTINGS_KEY)
  if (!settings) return { ...DEFAULT_UNIVERSAL_HTTP_SETTINGS }
  return { ...DEFAULT_UNIVERSAL_HTTP_SETTINGS, ...settings }
}

/** 保存通用 HTTP Provider 配置（部分更新）。 */
export async function saveUniversalHTTPSettings(settings: Partial<UniversalHTTPSettings>): Promise<void> {
  const current = await getUniversalHTTPSettings()
  const updated = { ...current, ...settings }
  await storage.set(UNIVERSAL_HTTP_SETTINGS_KEY, updated)
}
