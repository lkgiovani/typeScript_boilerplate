import type { IncomingMessage } from 'node:http';
import type { FastifyRequest, FastifySchema, RawServerDefault, RouteGenericInterface } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';

/**
 * Request of a route whose schema is made of Zod objects. Controllers declare only the parts they
 * read (`TypedRequest<{ body: typeof createUserBody }>`) and get `request.body` already inferred.
 */
type TypedRequest<Schema extends FastifySchema> = FastifyRequest<
  RouteGenericInterface,
  RawServerDefault,
  IncomingMessage,
  Schema,
  ZodTypeProvider
>;

export type { TypedRequest };
