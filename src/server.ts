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

/** Builds the HTTP app from a container. Tests pass a child container with fakes. */
function buildApp(container: DependencyContainer) {
  const app = fastify().withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.register(errorHandler(container.resolve<LoggerProvider>(SHARED_DEPENDENCIES.Logger)));
  app.register(requestContext);
  app.register(httpMetrics);
  app.register(securityPlugins);
  app.register(docsPlugins);
  app.register(appRoutes(container));

  return app;
}

export { buildApp };
