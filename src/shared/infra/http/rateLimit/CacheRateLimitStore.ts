import type { FastifyRateLimitStoreCtor } from '@fastify/rate-limit';
import type { CacheProvider } from '@shared/domain/providers/CacheProvider/CacheProvider';

const KEY_PREFIX = 'ratelimit:';
const DEFAULT_WINDOW_MS = 60_000;

type IncrementCallback = (error: Error | null, result?: { current: number; ttl: number }) => void;

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

/**
 * The plugin hands the store its merged parameters: `routeInfo` names the route when the limiter
 * protects one. Each such route counts separately; the global limit shares one counter per client.
 */
function scopeOf(options: unknown): string {
  const { method, url } = asRecord(asRecord(options).routeInfo);
  return typeof url === 'string' ? `${[method].flat().join(',')}:${url}:` : '';
}

function windowOf(options: unknown): number {
  const { timeWindow } = asRecord(options);
  return typeof timeWindow === 'number' ? timeWindow : DEFAULT_WINDOW_MS;
}

/**
 * Store of @fastify/rate-limit on top of the shared cache (Redis), so the limits hold across instances
 * and restarts. A cache failure is reported to the plugin, which rejects the request: the limiter never
 * fails open.
 */
function cacheRateLimitStore(cache: CacheProvider): FastifyRateLimitStoreCtor {
  return class CacheRateLimitStore {
    private readonly scope: string;
    private readonly windowMs: number;

    constructor(options: unknown) {
      this.scope = scopeOf(options);
      this.windowMs = windowOf(options);
    }

    incr(key: string, callback: IncrementCallback, timeWindow: number = this.windowMs): void {
      cache.increment(`${KEY_PREFIX}${this.scope}${key}`, timeWindow).then(
        counter => callback(null, { current: counter.current, ttl: counter.ttlMs }),
        error => callback(error instanceof Error ? error : new Error(String(error))),
      );
    }

    child(options: unknown): CacheRateLimitStore {
      return new CacheRateLimitStore(options);
    }
  };
}

export { cacheRateLimitStore };
