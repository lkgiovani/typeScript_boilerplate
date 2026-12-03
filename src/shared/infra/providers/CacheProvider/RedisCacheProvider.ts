import type { CacheProvider, WindowCounter } from '@shared/domain/providers/CacheProvider/CacheProvider';
import { safe } from '@shared/infra/decorators/safe';
import { trace } from '@shared/infra/decorators/trace';
import { RedisClient } from 'bun';

interface RedisCacheConfig {
  url: string;
  maxRetries: number;
}

// INCR and the expiry must be one step: a counter left without expiry would block its key forever.
const INCREMENT_SCRIPT = `
local current = redis.call('INCR', KEYS[1])
local ttl = redis.call('PTTL', KEYS[1])
if current == 1 or ttl < 0 then
  redis.call('PEXPIRE', KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return {current, ttl}
`;

class RedisCacheProvider implements CacheProvider {
  private readonly client: RedisClient;

  constructor(config: RedisCacheConfig) {
    this.client = new RedisClient(config.url, { maxRetries: config.maxRetries });
  }

  @trace()
  async save<T>(key: string, value: T, ttl?: number): Promise<void> {
    const serialized = JSON.stringify(value);

    if (ttl) {
      await this.client.send('SET', [key, serialized, 'EX', String(ttl)]);
      return;
    }

    await this.client.set(key, serialized);
  }

  @trace()
  @safe()
  async recover<T>(key: string): Promise<T | null> {
    return this.recoverUnsafe<T>(key);
  }

  @trace()
  async recoverUnsafe<T>(key: string): Promise<T | null> {
    const value = await this.client.get(key);

    if (value === null) {
      return null;
    }

    return JSON.parse(value) as T;
  }

  @trace()
  async exists(key: string): Promise<boolean> {
    return this.client.exists(key);
  }

  @trace()
  async invalidate(key: string): Promise<void> {
    await this.client.del(key);
  }

  @trace()
  async increment(key: string, windowMs: number): Promise<WindowCounter> {
    const reply: unknown = await this.client.send('EVAL', [INCREMENT_SCRIPT, '1', key, String(windowMs)]);
    const [current, ttlMs] = Array.isArray(reply) ? reply.map(Number) : [];
    if (current === undefined || ttlMs === undefined || Number.isNaN(current) || Number.isNaN(ttlMs)) {
      throw new Error('unexpected reply from the cache counter');
    }
    return { current, ttlMs };
  }

  @trace()
  @safe(false)
  async ping(): Promise<boolean> {
    await this.client.send('PING', []);
    return true;
  }
}

export { type RedisCacheConfig, RedisCacheProvider };
