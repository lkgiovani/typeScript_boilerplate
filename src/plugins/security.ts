import type { HttpConfig } from '@config/http';
import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import fastifyRateLimit from '@fastify/rate-limit';
import type { CacheProvider } from '@shared/domain/providers/CacheProvider/CacheProvider';
import { cacheRateLimitStore } from '@shared/infra/http/rateLimit/CacheRateLimitStore';
import fp from 'fastify-plugin';

interface SecurityOptions {
  config: HttpConfig;
  /** Backs the rate limit counters, so they are shared by every instance. */
  cache: CacheProvider;
}

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

export const securityPlugins = fp<SecurityOptions>(async (app, { config, cache }) => {
  // The API answers JSON and two form pages: nothing may be loaded, framed or submitted elsewhere.
  app.register(helmet, {
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'none'"],
        baseUri: ["'none'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    },
    // HSTS only where TLS is certain: in development the API is served over plain HTTP.
    strictTransportSecurity: config.production ? { maxAge: ONE_YEAR_SECONDS, includeSubDomains: true } : false,
    referrerPolicy: { policy: 'no-referrer' },
    crossOriginResourcePolicy: { policy: 'same-site' },
  });

  // Browsers may call the API only from the configured origins. An origin outside the list gets no
  // CORS headers, so a foreign page can neither read a response nor send credentials.
  app.register(cors, {
    origin: config.corsAllowedOrigins.length > 0 ? config.corsAllowedOrigins : false,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'X-Auth-Mode', 'X-Device-ID', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset', 'Retry-After'],
    maxAge: 600,
  });

  // Web clients receive the tokens in httpOnly cookies (`X-Auth-Mode: cookie`, see modules/auth).
  app.register(cookie);

  // Filled by the Authenticator hooks (shared/infra/http/auth/httpAuth.ts).
  app.decorateRequest('principal', null);

  // Global limit per client IP. Credential routes replace it with stricter ones (shared/infra/http/rateLimit).
  // `request.ip` honors X-Forwarded-For only from TRUSTED_PROXIES (see server.ts).
  app.register(fastifyRateLimit, {
    max: config.rateLimit.global.max,
    timeWindow: config.rateLimit.global.windowMs,
    keyGenerator: request => request.ip,
    store: cacheRateLimitStore(cache),
    // A limiter that cannot count must not let everything through.
    skipOnError: false,
  });
});
