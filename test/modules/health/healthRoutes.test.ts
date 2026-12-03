import { describe, expect, test } from 'bun:test';
import { HEALTH_DEPENDENCIES } from '@modules/health/token';
import { SHARED_DEPENDENCIES } from '@shared/token';
import { container } from '@/container';
import { buildApp } from '@/server';
import { fakeAuthenticator, fakeCache, fakeLogger } from '../../fakes';
import { testHttpConfig } from '../../support/app';

function makeApp({ database = true, cache = true, http = testHttpConfig() } = {}) {
  const logger = fakeLogger();
  const child = container.createChildContainer();

  child.register(SHARED_DEPENDENCIES.Logger, { useValue: logger });
  child.register(SHARED_DEPENDENCIES.CacheProvider, { useValue: fakeCache(cache) });
  child.register(HEALTH_DEPENDENCIES.HealthRepository, { useValue: { ping: async () => database } });
  child.register(SHARED_DEPENDENCIES.Authenticator, { useValue: fakeAuthenticator() });

  return { app: buildApp(child, http), logger };
}

describe('health routes', () => {
  test('GET /health returns 200 and echoes x-request-id', async () => {
    const { app } = makeApp();

    const response = await app.inject({ method: 'GET', url: '/health', headers: { 'x-request-id': 'req-1' } });

    expect(response.statusCode).toBe(200);
    expect(response.headers['x-request-id']).toBe('req-1');
    expect(response.json<object>()).not.toHaveProperty('uptime');
    expect(response.json<unknown>()).toMatchObject({ status: 'healthy' });
  });

  test('an unsafe x-request-id is replaced by a generated one', async () => {
    const { app } = makeApp();

    for (const id of ['a'.repeat(65), 'bad id', 'x\u202Ey']) {
      const response = await app.inject({ method: 'GET', url: '/health', headers: { 'x-request-id': id } });
      expect(response.headers['x-request-id']).toMatch(/^[0-9A-Z]{26}$/);
    }
  });

  test('responses carry the security headers and CORS answers only allowed origins', async () => {
    const { app } = makeApp({ http: testHttpConfig({ corsAllowedOrigins: ['https://app.example.com'] }) });

    const plain = await app.inject({ method: 'GET', url: '/health' });
    expect(plain.headers).toMatchObject({
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'SAMEORIGIN',
      'referrer-policy': 'no-referrer',
    });
    expect(plain.headers['content-security-policy']).toContain("default-src 'none'");
    expect(plain.headers['strict-transport-security']).toBeUndefined();

    const allowed = await app.inject({ method: 'GET', url: '/health', headers: { origin: 'https://app.example.com' } });
    expect(allowed.headers['access-control-allow-origin']).toBe('https://app.example.com');
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const foreign = await app.inject({
      method: 'GET',
      url: '/health',
      headers: { origin: 'https://evil.example.com' },
    });
    expect(foreign.headers['access-control-allow-origin']).toBeUndefined();
  });

  test('production sends HSTS; docs are off unless enabled', async () => {
    const { app } = makeApp({ http: testHttpConfig({ production: true, docsEnabled: false }) });

    expect((await app.inject({ method: 'GET', url: '/health' })).headers['strict-transport-security']).toContain(
      'max-age=',
    );
    expect((await app.inject({ method: 'GET', url: '/docs/json' })).statusCode).toBe(404);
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

  test('rate limit answers 429 instead of 500; probes are exempt', async () => {
    const { app, logger } = makeApp({
      http: testHttpConfig({
        rateLimit: {
          global: { max: 3, windowMs: 60_000 },
          auth: { max: 3, windowMs: 60_000 },
          account: { max: 3, windowMs: 60_000 },
        },
      }),
    });
    app.register(async scope => scope.get('/limited', async () => ({ ok: true })));

    let last = await app.inject({ method: 'GET', url: '/limited' });
    for (let i = 0; i < 3; i++) last = await app.inject({ method: 'GET', url: '/limited' });

    expect(last.statusCode).toBe(429);
    expect(last.json<unknown>()).toMatchObject({ status: 429, error: 'Too Many Requests' });
    expect(logger.errors).toHaveLength(0);
    for (let i = 0; i < 5; i++) expect((await app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
  });

  test('the limit fails closed when the counter store is down', async () => {
    const { app } = makeApp({ cache: false });
    app.register(async scope => scope.get('/limited', async () => ({ ok: true })));

    expect((await app.inject({ method: 'GET', url: '/limited' })).statusCode).toBe(500);
  });
});
