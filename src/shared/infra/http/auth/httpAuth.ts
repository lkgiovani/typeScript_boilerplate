import { PermissionDeniedException } from '@shared/domain/exceptions/PermissionDeniedException';
import { UnauthenticatedException } from '@shared/domain/exceptions/UnauthenticatedException';
import type { FastifyReply, FastifyRequest } from 'fastify';

/**
 * Contract between the module that authenticates HTTP requests (auth) and every module that only
 * needs to know who is calling. Modules depend on this file, never on the auth module.
 */

/** The authenticated caller of a request. */
interface Principal {
  userId: number;
  email: string;
  admin: boolean;
  tokenId: string;
  tokenExpiresAt: Date;
}

/** Route hook (`onRequest`). Throwing rejects the request through the error handler. */
type AuthHook = (request: FastifyRequest, reply: FastifyReply) => Promise<void>;

/** Produces the hooks that authenticate a request and attach its Principal. Implemented by the auth module. */
interface Authenticator {
  /** Rejects unauthenticated requests. */
  required: AuthHook;
  /** Attaches the Principal when a valid token is present; anonymous requests go through. */
  optional: AuthHook;
}

function setPrincipal(request: FastifyRequest, principal: Principal): void {
  request.principal = principal;
}

function principalOf(request: FastifyRequest): Principal | null {
  return request.principal;
}

/** The caller of a route that runs after `Authenticator.required`. */
function requirePrincipal(request: FastifyRequest): Principal {
  if (!request.principal) throw new UnauthenticatedException('authentication required');
  return request.principal;
}

/** Rejects callers that are not administrators. Must run after `Authenticator.required`. */
const requireAdmin: AuthHook = async request => {
  if (!request.principal?.admin) throw new PermissionDeniedException('admin access required');
};

export { type AuthHook, type Authenticator, type Principal, principalOf, requireAdmin, requirePrincipal, setPrincipal };
