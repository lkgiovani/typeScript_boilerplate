import { describe, expect, test } from 'bun:test';
import { randomBytes } from 'node:crypto';
import { parseEnv } from '@config/env';

const secret = () => randomBytes(32).toString('hex');

function valid(overrides: Record<string, string | undefined> = {}) {
  return {
    DATABASE_URL: 'postgres://db/app',
    JWT_ACCESS_SECRET: secret(),
    JWT_REFRESH_SECRET: secret(),
    PAYMENT_GATEWAY: 'mock',
    ...overrides,
  };
}

/** The variables that failed, never their values. */
function failures(source: Record<string, string | undefined>): string[] {
  const parsed = parseEnv(source);
  return parsed.success ? [] : parsed.error.issues.map(issue => issue.path.join('.'));
}

describe('environment validation', () => {
  test('a valid set parses, with safe development defaults', () => {
    const parsed = parseEnv(valid());

    expect(parsed.success).toBe(true);
    expect(parsed.data).toMatchObject({
      DOCS_ENABLED: true,
      DATABASE_SSL: false,
      REDIS_TLS: false,
      SMTP_REQUIRE_TLS: false,
      REQUIRE_EMAIL_VERIFICATION: true,
      CORS_ALLOWED_ORIGINS: [],
      TRUSTED_PROXIES: [],
      RATE_LIMIT_MAX: 100,
      RATE_LIMIT_AUTH_MAX: 10,
      RATE_LIMIT_ACCOUNT_MAX: 10,
    });
  });

  test('production turns docs off and TLS on unless told otherwise', () => {
    const parsed = parseEnv(
      valid({
        NODE_ENV: 'production',
        PAYMENT_GATEWAY: 'stripe',
        STRIPE_SECRET_KEY: 'sk',
        STRIPE_WEBHOOK_SECRET: 'wh',
      }),
    );

    expect(parsed.data).toMatchObject({
      DOCS_ENABLED: false,
      DATABASE_SSL: true,
      REDIS_TLS: true,
      SMTP_REQUIRE_TLS: true,
    });
  });

  test.each([
    ['short', 'a1b2c3d4'],
    ['documented placeholder', 'change-me-access-secret-at-least-32-chars'],
    ['placeholder wording', 'please-replace-me-with-a-real-random-value-0123'],
    ['repetitive', 'abababababababababababababababababab'],
  ])('a %s JWT secret is refused', (_kind, value) => {
    expect(failures(valid({ JWT_ACCESS_SECRET: value }))).toEqual(['JWT_ACCESS_SECRET']);
  });

  test('the two JWT secrets must differ', () => {
    const shared = secret();

    expect(failures(valid({ JWT_ACCESS_SECRET: shared, JWT_REFRESH_SECRET: shared }))).toEqual(['JWT_REFRESH_SECRET']);
  });

  test('Stripe needs both keys; an empty webhook secret is not "no verification"', () => {
    expect(failures(valid({ PAYMENT_GATEWAY: 'stripe', STRIPE_SECRET_KEY: 'sk', STRIPE_WEBHOOK_SECRET: '' }))).toEqual([
      'STRIPE_WEBHOOK_SECRET',
    ]);
  });

  test('the mock gateway is refused in production', () => {
    expect(failures(valid({ NODE_ENV: 'production' }))).toEqual(['PAYMENT_GATEWAY']);
  });

  test('origin lists accept origins only', () => {
    expect(failures(valid({ CORS_ALLOWED_ORIGINS: 'https://a.example.com, http://localhost:5173' }))).toEqual([]);
    for (const value of ['*', 'https://a.example.com/path', 'a.example.com']) {
      expect(failures(valid({ CORS_ALLOWED_ORIGINS: value }))).toEqual(['CORS_ALLOWED_ORIGINS']);
      expect(failures(valid({ ALLOWED_RETURN_ORIGINS: value }))).toEqual(['ALLOWED_RETURN_ORIGINS']);
    }
  });

  test('an empty value means unset', () => {
    const parsed = parseEnv(valid({ DOCS_ENABLED: '', RATE_LIMIT_MAX: '', REQUIRE_EMAIL_VERIFICATION: '' }));

    expect(parsed.data).toMatchObject({ DOCS_ENABLED: true, RATE_LIMIT_MAX: 100, REQUIRE_EMAIL_VERIFICATION: true });
  });

  test('error messages never contain the rejected value', () => {
    const value = 'change-me-access-secret-at-least-32-chars';
    const parsed = parseEnv(valid({ JWT_ACCESS_SECRET: value }));

    expect(JSON.stringify(parsed.error?.issues)).not.toContain(value);
  });
});
