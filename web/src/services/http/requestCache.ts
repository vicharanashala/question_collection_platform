interface CacheEntry<T> {
  data: T
  expiresAt: number
}

const memoryCache = new Map<string, CacheEntry<unknown>>()

export function getCache<T>(key: string, _maxAgeMs: number): T | null {
  const entry = memoryCache.get(key) as CacheEntry<T> | undefined
  if (!entry) return null
  if (Date.now() > entry.expiresAt) {
    memoryCache.delete(key)
    return null
  }
  return entry.data
}

export function setCache<T>(key: string, data: T, ttlMs: number): void {
  memoryCache.set(key, { data, expiresAt: Date.now() + ttlMs })
}

export function invalidateCache(pattern?: string): void {
  if (!pattern) {
    memoryCache.clear()
    return
  }
  for (const k of memoryCache.keys()) {
    if (k.includes(pattern)) memoryCache.delete(k)
  }
}

export const cache = { invalidate: invalidateCache }
