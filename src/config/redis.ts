import { env } from '@config/env';

function buildRedisUrl(host: string, port: number, password: string | undefined, tls: boolean): string {
  const auth = password ? `:${encodeURIComponent(password)}@` : '';
  return `${tls ? 'rediss' : 'redis'}://${auth}${host}:${port}`;
}

export const cacheConfig = {
  url: buildRedisUrl(env.REDIS_HOST, env.REDIS_PORT, env.REDIS_PASSWORD, env.REDIS_TLS),
  maxRetries: 3,
};

export { buildRedisUrl };
