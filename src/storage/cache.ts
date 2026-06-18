import { hashText } from "../utils"

// IndexedDB 数据库与对象存储常量
const DB_NAME = "lingua-flow-cache"
const DB_VERSION = 6
const STORE_NAME = "translations"

// 缓存 key 版本号：升级时 bump 即可让旧缓存自动失效
// v2 变更：从 key 中移除 sourceLanguage，格式为 SHA-256(v2:text:targetLanguage:provider)
const CACHE_KEY_VERSION = 2

export interface CacheEntry {
  key: string
  originalText: string
  translatedText: string
  targetLanguage: string
  provider: string
  timestamp: number
}

/**
 * 打开（必要时初始化）IndexedDB 数据库。
 * 升级时删除旧 store 重建，确保索引结构一致。
 */
function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (db.objectStoreNames.contains(STORE_NAME)) {
        db.deleteObjectStore(STORE_NAME)
      }
      const store = db.createObjectStore(STORE_NAME, { keyPath: "key" })
      // timestamp 索引：用于按时间清理/查询
      store.createIndex("timestamp", "timestamp", { unique: false })
      // translatedText 索引：用于反向查找原文（如复制译文时还原原文）
      store.createIndex("translatedText", "translatedText", { unique: false })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

/**
 * 生成缓存 key：SHA-256(v{version}:{text}:{targetLanguage}:{provider})
 * 版本号用于在缓存结构变更时整体失效旧条目。
 */
async function getCacheKey(
  text: string,
  targetLanguage: string,
  provider: string
): Promise<string> {
  return hashText(`v${CACHE_KEY_VERSION}:${text}:${targetLanguage}:${provider}`)
}

/**
 * 读取缓存的翻译结果。
 * @returns 命中则返回 CacheEntry，否则返回 null
 */
export async function getCachedTranslation(
  text: string,
  targetLanguage: string,
  provider: string
): Promise<CacheEntry | null> {
  const db = await openDB()
  const key = await getCacheKey(text, targetLanguage, provider)

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly")
    const store = tx.objectStore(STORE_NAME)
    const request = store.get(key)
    request.onsuccess = () => resolve(request.result ?? null)
    request.onerror = () => reject(request.error)
  })
}

/**
 * 写入翻译缓存。key 与 timestamp 由内部生成，调用方无需提供。
 */
export async function setCachedTranslation(entry: Omit<CacheEntry, "key" | "timestamp">): Promise<void> {
  const db = await openDB()
  const key = await getCacheKey(entry.originalText, entry.targetLanguage, entry.provider)

  const cacheEntry: CacheEntry = {
    key,
    ...entry,
    timestamp: Date.now(),
  }

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite")
    const store = tx.objectStore(STORE_NAME)
    const request = store.put(cacheEntry)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}

/** 清空所有翻译缓存。 */
export async function clearCache(): Promise<void> {
  const db = await openDB()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite")
    const store = tx.objectStore(STORE_NAME)
    const request = store.clear()
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
  })
}

/**
 * 反向查找：根据译文查回原文。
 * 用于在用户复制译文时还原原文等场景。
 */
export async function findOriginalByTranslated(
  translatedText: string
): Promise<string | null> {
  const db = await openDB()

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly")
    const store = tx.objectStore(STORE_NAME)
    const index = store.index("translatedText")
    const request = index.get(translatedText)
    request.onsuccess = () => {
      const result = request.result as CacheEntry | undefined
      resolve(result?.originalText ?? null)
    }
    request.onerror = () => reject(request.error)
  })
}
