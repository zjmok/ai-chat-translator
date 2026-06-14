import { hashText } from "../utils"

const DB_NAME = "lingua-flow-cache"
const DB_VERSION = 5
const STORE_NAME = "translations"

// Cache key version: bump to invalidate all old entries on schema/logic changes
const CACHE_KEY_VERSION = 1

export interface CacheEntry {
  key: string
  originalText: string
  translatedText: string
  sourceLanguage: string
  targetLanguage: string
  provider: string
  timestamp: number
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      // Delete old store and recreate with all indexes
      if (db.objectStoreNames.contains(STORE_NAME)) {
        db.deleteObjectStore(STORE_NAME)
      }
      const store = db.createObjectStore(STORE_NAME, { keyPath: "key" })
      store.createIndex("timestamp", "timestamp", { unique: false })
      store.createIndex("translatedText", "translatedText", { unique: false })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function getCacheKey(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  provider: string
): Promise<string> {
  return hashText(`v${CACHE_KEY_VERSION}:${text}:${sourceLanguage}:${targetLanguage}:${provider}`)
}

export async function getCachedTranslation(
  text: string,
  sourceLanguage: string,
  targetLanguage: string,
  provider: string
): Promise<CacheEntry | null> {
  const db = await openDB()
  const key = await getCacheKey(text, sourceLanguage, targetLanguage, provider)

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly")
    const store = tx.objectStore(STORE_NAME)
    const request = store.get(key)
    request.onsuccess = () => resolve(request.result ?? null)
    request.onerror = () => reject(request.error)
  })
}

export async function setCachedTranslation(entry: Omit<CacheEntry, "key" | "timestamp">): Promise<void> {
  const db = await openDB()
  const key = await getCacheKey(entry.originalText, entry.sourceLanguage, entry.targetLanguage, entry.provider)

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
