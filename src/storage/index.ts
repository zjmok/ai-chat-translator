// 存储层统一出口：缓存（IndexedDB）+ 设置（chrome.storage）
export { getCachedTranslation, setCachedTranslation, clearCache, findOriginalByTranslated, type CacheEntry } from "./cache"
export {
  storage,
  type TranslationMode,
  type ThemeMode,
  type AIProviderSettings,
  type UniversalHTTPSettings,
  type AppSettings,
  DEFAULT_AI_PROMPT_TEMPLATE,
  DEFAULT_UNIVERSAL_HTTP_SETTINGS,
  getSettings,
  saveSettings,
  getAIProviderSettings,
  saveAIProviderSettings,
  resetSettings,
  getUniversalHTTPSettings,
  saveUniversalHTTPSettings,
} from "./settings"
