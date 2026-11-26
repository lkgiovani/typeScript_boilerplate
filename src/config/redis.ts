import { env } from '@config/env';

function buildRedisUrl(host: string, port: number, password?: string): string {
  const auth = password ? `:${encodeURIComponent(password)}@` : '';
  return `redis://${auth}${host}:${port}`;
}

export const cacheConfig = {
  url: buildRedisUrl(env.REDIS_HOST, env.REDIS_PORT, env.REDIS_PASSWORD),
  maxRetries: 3,
};
