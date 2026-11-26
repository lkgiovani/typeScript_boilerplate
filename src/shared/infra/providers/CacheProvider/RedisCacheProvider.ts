import type { CacheProvider } from '@shared/domain/providers/CacheProvider/CacheProvider';
import { safe } from '@shared/infra/decorators/safe';
import { trace } from '@shared/infra/decorators/trace';
import { RedisClient } from 'bun';

interface RedisCacheConfig {
  url: string;
  maxRetries: number;
}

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
  @safe(false)
  async ping(): Promise<boolean> {
    await this.client.send('PING', []);
    return true;
  }
}

export { type RedisCacheConfig, RedisCacheProvider };
