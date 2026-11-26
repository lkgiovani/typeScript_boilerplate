import type { SecurityController } from '@modules/security/infra/http/controller/SecurityController';
import { blockedUserParams } from '@modules/security/infra/http/schemas/securitySchemas';
import { type Authenticator, requireAdmin } from '@shared/infra/http/auth/httpAuth';
import {
  ForbiddenResponse,
  MessageResponse,
  NotFoundResponse,
  UnauthorizedResponse,
} from '@shared/infra/http/schemas/errorSchemas';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';

function securityRoutes(controller: SecurityController, auth: Authenticator): FastifyPluginCallbackZod {
  return (app, _options, done) => {
    app.post(
      '/api/security/users/:id/unblock',
      {
        onRequest: [auth.required, requireAdmin],
        schema: {
          summary: 'Lift the active security block of a user (admin)',
          tags: ['Security'],
          security: [{ bearerAuth: [] }],
          params: blockedUserParams,
          response: {
            200: MessageResponse,
            401: UnauthorizedResponse,
            403: ForbiddenResponse,
            404: NotFoundResponse,
          },
        },
      },
      controller.unblockUser.bind(controller),
    );

    done();
  };
}

export { securityRoutes };
