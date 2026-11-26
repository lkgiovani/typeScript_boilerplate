import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import fastifyRateLimit from '@fastify/rate-limit';
import fp from 'fastify-plugin';

export const securityPlugins = fp(async app => {
  app.register(cors, {
    origin: true,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['*'],
    exposedHeaders: ['*'],
  });

  // Web clients receive the tokens in httpOnly cookies (`X-Auth-Mode: cookie`, see modules/auth).
  app.register(cookie);

  // Filled by the Authenticator hooks (shared/infra/http/auth/httpAuth.ts).
  app.decorateRequest('principal', null);

  app.register(fastifyRateLimit, {
    max: 100,
    timeWindow: '1 minute',
    keyGenerator: req => req.ip,
    skipOnError: true,
  });
});
