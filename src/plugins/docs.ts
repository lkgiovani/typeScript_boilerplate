import { env } from '@config/env';
import swagger from '@fastify/swagger';
import fastifySwaggerUi from '@fastify/swagger-ui';
import fp from 'fastify-plugin';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';

export const docsPlugins = fp(async app => {
  app.register(swagger, {
    openapi: {
      info: {
        title: env.SERVICE_NAME,
        version: env.VERSION,
      },
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
      },
    },
    // Route schemas are Zod objects; convert them to JSON Schema for the OpenAPI document.
    transform: jsonSchemaTransform,
  });

  app.register(fastifySwaggerUi, { routePrefix: '/docs' });
});
