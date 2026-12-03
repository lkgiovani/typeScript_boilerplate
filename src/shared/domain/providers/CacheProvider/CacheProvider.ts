/** A counter that lives for one fixed window. */
interface WindowCounter {
  /** Hits counted in the current window, this one included. */
  current: number;
  /** Milliseconds until the window ends. */
  ttlMs: number;
}

interface CacheProvider {
  /** `ttl` in seconds; without it the key never expires. */
  save<T>(key: string, value: T, ttl?: number): Promise<void>;
  /** Returns null on a miss and also when the cache is unreachable. */
  recover<T>(key: string): Promise<T | null>;
  /** Like `recover`, but propagates cache failures. */
  recoverUnsafe<T>(key: string): Promise<T | null>;
  exists(key: string): Promise<boolean>;
  invalidate(key: string): Promise<void>;
  /**
   * Counts one hit on `key`, atomically. The first hit opens a window of `windowMs`; the counter is
   * dropped when it ends. Propagates cache failures, so a limiter built on it never fails open.
   */
  increment(key: string, windowMs: number): Promise<WindowCounter>;
  ping(): Promise<boolean>;
}

export type { CacheProvider, WindowCounter };
