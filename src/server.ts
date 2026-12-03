import { type HttpConfig, httpConfig } from '@config/http';
import type { CacheProvider } from '@shared/domain/providers/CacheProvider/CacheProvider';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';
import { errorHandler } from '@shared/infra/http/hooks/errorHandler';
import { httpMetrics } from '@shared/infra/http/hooks/httpMetrics';
import { requestContext } from '@shared/infra/http/hooks/requestContext';
import { SHARED_DEPENDENCIES } from '@shared/token';
import fastify from 'fastify';
import { serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import type { DependencyContainer } from 'tsyringe';
import { docsPlugins } from '@/plugins/docs';
import { securityPlugins } from '@/plugins/security';
import { appRoutes } from '@/routes';

/**
 * Builds the HTTP app from a container. Tests pass a child container with fakes and, when they
 * exercise the edge (CORS, rate limits, docs), their own `config`.
 */
function buildApp(container: DependencyContainer, config: HttpConfig = httpConfig) {
  const app = fastify({
    // `request.ip` is the socket address unless the request came through one of these proxies.
    trustProxy: config.trustedProxies.length > 0 ? config.trustedProxies : false,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.register(errorHandler(container.resolve<LoggerProvider>(SHARED_DEPENDENCIES.Logger)));
  app.register(requestContext);
  app.register(httpMetrics);
  app.register(securityPlugins, {
    config,
    cache: container.resolve<CacheProvider>(SHARED_DEPENDENCIES.CacheProvider),
  });
  if (config.docsEnabled) app.register(docsPlugins);
  app.register(appRoutes(container, config));

  return app;
}

export { buildApp };
