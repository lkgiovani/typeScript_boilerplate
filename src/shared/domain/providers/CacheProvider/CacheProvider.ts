interface CacheProvider {
  /** `ttl` in seconds; without it the key never expires. */
  save<T>(key: string, value: T, ttl?: number): Promise<void>;
  /** Returns null on a miss and also when the cache is unreachable. */
  recover<T>(key: string): Promise<T | null>;
  /** Like `recover`, but propagates cache failures. */
  recoverUnsafe<T>(key: string): Promise<T | null>;
  exists(key: string): Promise<boolean>;
  invalidate(key: string): Promise<void>;
  ping(): Promise<boolean>;
}

export type { CacheProvider };
