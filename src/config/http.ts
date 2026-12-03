import { env } from '@config/env';

const MINUTE_MS = 60_000;

/** What the HTTP edge needs: who is trusted, who may call, and how often. */
export const httpConfig = {
  production: env.NODE_ENV === 'production',
  docsEnabled: env.DOCS_ENABLED,
  /** Proxies whose X-Forwarded-For is honored; empty means the socket address is the client address. */
  trustedProxies: env.TRUSTED_PROXIES,
  corsAllowedOrigins: env.CORS_ALLOWED_ORIGINS,
  rateLimit: {
    /** Every route, per IP. */
    global: { max: env.RATE_LIMIT_MAX, windowMs: MINUTE_MS },
    /** Credential routes, per IP. */
    auth: { max: env.RATE_LIMIT_AUTH_MAX, windowMs: MINUTE_MS },
    /** Credential routes, per account. */
    account: { max: env.RATE_LIMIT_ACCOUNT_MAX, windowMs: 15 * MINUTE_MS },
  },
};

export type HttpConfig = typeof httpConfig;
