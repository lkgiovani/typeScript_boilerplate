import { describe, expect, test } from 'bun:test';
import { HEALTH_DEPENDENCIES } from '@modules/health/token';
import { SHARED_DEPENDENCIES } from '@shared/token';
import { container } from '@/container';
import { buildApp } from '@/server';
import { fakeAuthenticator, fakeCache, fakeLogger } from '../../fakes';

function makeApp({ database = true, cache = true } = {}) {
  const logger = fakeLogger();
  const child = container.createChildContainer();

  child.register(SHARED_DEPENDENCIES.Logger, { useValue: logger });
  child.register(SHARED_DEPENDENCIES.CacheProvider, { useValue: fakeCache(cache) });
  child.register(HEALTH_DEPENDENCIES.HealthRepository, { useValue: { ping: async () => database } });
  child.register(SHARED_DEPENDENCIES.Authenticator, { useValue: fakeAuthenticator() });

  return { app: buildApp(child), logger };
}

describe('health routes', () => {
  test('GET /health returns 200 and echoes x-request-id', async () => {
    const { app } = makeApp();

    const response = await app.inject({ method: 'GET', url: '/health', headers: { 'x-request-id': 'req-1' } });

    expect(response.statusCode).toBe(200);
    expect(response.headers['x-request-id']).toBe('req-1');
    expect(response.json<unknown>()).toMatchObject({ status: 'healthy', uptime: expect.any(Number) });
  });

  test('GET /ready returns 200 when every dependency is up', async () => {
    const { app } = makeApp();

    const response = await app.inject({ method: 'GET', url: '/ready' });

    expect(response.statusCode).toBe(200);
    expect(response.json<unknown>()).toEqual({
      status: 'healthy',
      components: { database: { status: 'healthy' }, cache: { status: 'healthy' } },
    });
  });

  test('GET /ready returns 503 with the failing component', async () => {
    const { app } = makeApp({ database: false });

    const response = await app.inject({ method: 'GET', url: '/ready' });

    expect(response.statusCode).toBe(503);
    expect(response.json<unknown>()).toEqual({
      status: 'unhealthy',
      components: { database: { status: 'unhealthy' }, cache: { status: 'healthy' } },
    });
  });

  test('GET /docs/json documents the zod schemas', async () => {
    const { app } = makeApp();

    const response = await app.inject({ method: 'GET', url: '/docs/json' });
    const document = response.json();

    expect(response.statusCode).toBe(200);
    expect(Object.keys(document.paths)).toEqual(expect.arrayContaining(['/health', '/ready']));
    expect(document.paths['/ready'].get.responses['503']).toBeDefined();
  });
});

describe('error handling', () => {
  test('unknown route returns the standard 404 body', async () => {
    const { app } = makeApp();

    const response = await app.inject({ method: 'GET', url: '/does-not-exist' });

    expect(response.statusCode).toBe(404);
    expect(response.json<unknown>()).toMatchObject({ status: 404, error: 'Not Found' });
  });

  test('unexpected errors return a generic 500 and are logged', async () => {
    const { app, logger } = makeApp();
    app.get('/boom', async () => {
      throw new Error('database password leaked here');
    });

    const response = await app.inject({ method: 'GET', url: '/boom' });

    expect(response.statusCode).toBe(500);
    expect(response.json<unknown>()).toEqual({
      status: 500,
      error: 'Internal Server Error',
      message: 'Internal Server Error',
    });
    expect(logger.errors).toHaveLength(1);
  });

  test('rate limit answers 429 instead of 500', async () => {
    const { app, logger } = makeApp();

    let last = await app.inject({ method: 'GET', url: '/health' });
    for (let i = 0; i < 100; i++) last = await app.inject({ method: 'GET', url: '/health' });

    expect(last.statusCode).toBe(429);
    expect(last.json<unknown>()).toMatchObject({ status: 429, error: 'Too Many Requests' });
    expect(logger.errors).toHaveLength(0);
  });
});
