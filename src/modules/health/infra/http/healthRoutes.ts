import type { HealthController } from '@modules/health/infra/http/controller/HealthController';
import { healthResponseSchema, readinessResponseSchema } from '@modules/health/infra/http/schemas/healthSchemas';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';

// Probes are not rate limited: the limiter counts in the cache, and /ready must answer 503 (not 500)
// when the cache is down.
const noRateLimit = { rateLimit: false } as const;

function healthRoutes(controller: HealthController): FastifyPluginCallbackZod {
  return (app, _options, done) => {
    app.get(
      '/health',
      {
        config: noRateLimit,
        schema: {
          summary: 'Liveness check',
          description: 'Returns 200 while the process is up.',
          tags: ['Health'],
          response: {
            200: healthResponseSchema,
          },
        },
      },
      controller.checkHealth.bind(controller),
    );

    app.get(
      '/ready',
      {
        config: noRateLimit,
        schema: {
          summary: 'Readiness check',
          description: 'Checks the database and the cache. Returns 503 when any of them is unhealthy.',
          tags: ['Health'],
          response: {
            200: readinessResponseSchema,
            503: readinessResponseSchema,
          },
        },
      },
      controller.checkReady.bind(controller),
    );

    done();
  };
}

export { healthRoutes };
