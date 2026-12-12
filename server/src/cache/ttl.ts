/**
 * In-process TTL cache with stale-while-revalidate.
 *
 * Rules:
 *  - fresh entry      -> serve from memory (HIT)
 *  - expired entry    -> serve the stale value immediately, refresh in the
 *                        background (STALE); a failed refresh keeps the stale
 *                        value rather than emptying the UI
 *  - missing entry    -> await the loader (MISS)
 */

export type CacheStatus = 'HIT' | 'MISS' | 'STALE';

export interface CacheResult<T> {
  value: T;
  status: CacheStatus;
  ageMs: number;
}

interface CacheEntry<T = unknown> {
  value: T;
  storedAt: number;
  ttlMs: number;
  refreshing: boolean;
}

export interface CacheStats {
  entries: number;
  hits: number;
  misses: number;
  stales: number;
}

export class TtlCache {
  private readonly entries = new Map<string, CacheEntry>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  private hits = 0;
  private misses = 0;
  private stales = 0;

  constructor(
    private readonly maxEntries = 500,
    private readonly now: () => number = () => Date.now()
  ) {}

  async get<T>(
    key: string,
    loader: () => Promise<T>,
    ttlMs: number,
    options: { forceRefresh?: boolean } = {}
  ): Promise<CacheResult<T>> {
    const entry = this.entries.get(key) as CacheEntry<T> | undefined;
    const currentTime = this.now();

    if (entry && !options.forceRefresh) {
      const ageMs = currentTime - entry.storedAt;
      if (ageMs <= entry.ttlMs) {
        this.hits += 1;
        return { value: entry.value, status: 'HIT', ageMs };
      }

      this.stales += 1;
      if (!entry.refreshing) {
        entry.refreshing = true;
        void loader()
          .then((value) => {
            this.entries.set(key, { value, storedAt: this.now(), ttlMs, refreshing: false });
          })
          .catch(() => {
            entry.refreshing = false;
          });
      }
      return { value: entry.value, status: 'STALE', ageMs };
    }

    // Concurrent callers share one upstream request. Without this, a page that
    // reads four derived resources at once would fire four identical upstream
    // calls and trip the provider's rate limit.
    const existing = this.inflight.get(key) as Promise<T> | undefined;
    if (existing) {
      this.hits += 1;
      const value = await existing;
      return { value, status: 'HIT', ageMs: 0 };
    }

    this.misses += 1;
    const request = loader();
    this.inflight.set(key, request as Promise<unknown>);
    try {
      const value = await request;
      this.entries.set(key, { value, storedAt: this.now(), ttlMs, refreshing: false });
      this.evictIfNeeded();
      return { value, status: 'MISS', ageMs: 0 };
    } finally {
      this.inflight.delete(key);
    }
  }

  peek<T>(key: string): T | undefined {
    return this.entries.get(key)?.value as T | undefined;
  }

  set<T>(key: string, value: T, ttlMs: number): void {
    this.entries.set(key, { value, storedAt: this.now(), ttlMs, refreshing: false });
    this.evictIfNeeded();
  }

  delete(key: string): void {
    this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
    this.inflight.clear();
  }

  stats(): CacheStats {
    return {
      entries: this.entries.size,
      hits: this.hits,
      misses: this.misses,
      stales: this.stales,
    };
  }

  private evictIfNeeded(): void {
    if (this.entries.size <= this.maxEntries) return;
    const overflow = this.entries.size - this.maxEntries;
    let removed = 0;
    for (const key of this.entries.keys()) {
      this.entries.delete(key);
      removed += 1;
      if (removed >= overflow) break;
    }
  }
}

export const CACHE_TTL = {
  calendar: 10 * 60_000,
  standings: 5 * 60_000,
  results: 6 * 60 * 60_000,
  seasonResults: 30 * 60_000,
  seasonStats: 10 * 60_000,
  sessions: 60_000,
  liveLaps: 15_000,
  liveIntervals: 10_000,
  historicalTelemetry: 24 * 60 * 60_000,
  weather: 60_000,
  stints: 60_000,
} as const;
