import type { Principal } from '@shared/infra/http/auth/httpAuth';

declare module 'fastify' {
  interface FastifyRequest {
    startTime?: number;
    /** Set by `Authenticator.required` / `optional` (see shared/infra/http/auth/httpAuth.ts). */
    principal: Principal | null;
  }
}
