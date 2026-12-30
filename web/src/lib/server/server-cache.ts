/**
 * Cache memori server terikat (bounded TTL cache) dengan request coalescing (singleflight)
 * untuk memangkas roundtrip jaringan berulang ke Supabase PostgreSQL & Auth tanpa mengubah klien.
 *
 * Fitur standar industri:
 * 1. Bounded size (`maxEntries`) agar pemakaian RAM server tetap terkendali.
 * 2. Singleflight (`coalesce`): permintaan serentak dengan key sama berbagi 1 eksekusi in-flight.
 * 3. Prefix/key invalidation eksplisit saat mutasi Admin agar data yang baru diubah langsung segar.
 * 4. Isolasi test: nonaktif otomatis pada lingkungan Vitest kecuali diaktifkan eksplisit per suite.
 */

interface CacheEntry<T> {
  value: T;
  expiresAtMs: number;
}

interface GlobalCacheStores {
  data: Map<string, CacheEntry<unknown>>;
  inFlight: Map<string, Promise<unknown>>;
  epoch: number;
  testOverrideEnabled: boolean;
}

const DEFAULT_MAX_ENTRIES = 2_000;
const GLOBAL_CACHE_KEY = "__timah_server_cache_v1__";

function getStores(): GlobalCacheStores {
  const g = globalThis as unknown as Record<string, GlobalCacheStores | undefined>;
  if (!g[GLOBAL_CACHE_KEY]) {
    g[GLOBAL_CACHE_KEY] = {
      data: new Map<string, CacheEntry<unknown>>(),
      inFlight: new Map<string, Promise<unknown>>(),
      epoch: 0,
      testOverrideEnabled: false
    };
  }
  return g[GLOBAL_CACHE_KEY];
}

export function isServerCacheActive(): boolean {
  const stores = getStores();
  if (process.env.VITEST === "true" || process.env.NODE_ENV === "test") {
    return stores.testOverrideEnabled;
  }
  return true;
}

export function setServerCacheEnabledInTest(enabled: boolean): void {
  getStores().testOverrideEnabled = enabled;
}

function pruneExpiredAndEnforceBound(data: Map<string, CacheEntry<unknown>>, nowMs: number): void {
  if (data.size < DEFAULT_MAX_ENTRIES) {
    return;
  }
  for (const [key, entry] of data.entries()) {
    if (entry.expiresAtMs <= nowMs) {
      data.delete(key);
    }
  }
  while (data.size >= DEFAULT_MAX_ENTRIES) {
    const oldestKey = data.keys().next().value as string | undefined;
    if (!oldestKey) {
      break;
    }
    data.delete(oldestKey);
  }
}

export function getCachedValue<T>(key: string, nowMs = Date.now()): T | undefined {
  if (!isServerCacheActive()) {
    return undefined;
  }
  const { data } = getStores();
  const entry = data.get(key);
  if (!entry) {
    return undefined;
  }
  if (entry.expiresAtMs <= nowMs) {
    data.delete(key);
    return undefined;
  }
  // Segarkan posisi LRU pada Map
  data.delete(key);
  data.set(key, entry);
  return entry.value as T;
}

export function setCachedValue<T>(key: string, value: T, ttlMs: number, nowMs = Date.now()): void {
  if (!isServerCacheActive() || ttlMs <= 0) {
    return;
  }
  const { data } = getStores();
  if (data.has(key)) {
    data.delete(key);
  } else {
    pruneExpiredAndEnforceBound(data, nowMs);
  }
  data.set(key, { value, expiresAtMs: nowMs + ttlMs });
}

export function invalidateCacheKey(key: string): void {
  const stores = getStores();
  stores.epoch += 1;
  stores.data.delete(key);
}

export function invalidateCacheByPrefix(prefix: string): void {
  const stores = getStores();
  stores.epoch += 1;
  for (const key of stores.data.keys()) {
    if (key.startsWith(prefix)) {
      stores.data.delete(key);
    }
  }
}

export function clearAllServerCaches(): void {
  const stores = getStores();
  stores.epoch += 1;
  stores.data.clear();
  stores.inFlight.clear();
}

/**
 * Mengambil dari cache TTL bila tersedia, atau menggabungkan permintaan paralel dengan key sama
 * (singleflight) sehingga hanya 1 query yang menembak backend/database.
 */
export async function getOrLoadWithCache<T>(params: {
  key: string;
  ttlMs: number;
  loader: () => Promise<T>;
  shouldCache?: (value: T) => boolean;
}): Promise<T> {
  if (!isServerCacheActive()) {
    return params.loader();
  }

  const nowMs = Date.now();
  const cached = getCachedValue<T>(params.key, nowMs);
  if (cached !== undefined) {
    return cached;
  }

  const stores = getStores();
  const existingPromise = stores.inFlight.get(params.key) as Promise<T> | undefined;
  if (existingPromise) {
    return existingPromise;
  }

  const startEpoch = stores.epoch;
  const promise = (async () => {
    try {
      const fresh = await params.loader();
      const canStore =
        stores.epoch === startEpoch && (params.shouldCache ? params.shouldCache(fresh) : true);
      if (canStore && params.ttlMs > 0) {
        setCachedValue(params.key, fresh, params.ttlMs);
      }
      return fresh;
    } finally {
      stores.inFlight.delete(params.key);
    }
  })();

  stores.inFlight.set(params.key, promise);
  return promise;
}
