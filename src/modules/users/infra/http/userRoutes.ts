import type { UserController } from '@modules/users/infra/http/controller/UserController';
import {
  createUserBody,
  profileResponse,
  updateMeBody,
  userIdParams,
  userSummaryResponse,
} from '@modules/users/infra/http/schemas/userSchemas';
import { type Authenticator, requireAdmin } from '@shared/infra/http/auth/httpAuth';
import {
  BadRequestResponse,
  ConflictResponse,
  ForbiddenResponse,
  NotFoundResponse,
  UnauthorizedResponse,
} from '@shared/infra/http/schemas/errorSchemas';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';

const bearer = [{ bearerAuth: [] }];

function userRoutes(controller: UserController, auth: Authenticator): FastifyPluginCallbackZod {
  return (app, _options, done) => {
    // The authenticated user manages their own profile.
    app.get(
      '/api/users/me',
      {
        onRequest: [auth.required],
        schema: {
          summary: 'Profile of the authenticated user',
          tags: ['Users'],
          security: bearer,
          response: { 200: profileResponse, 401: UnauthorizedResponse, 404: NotFoundResponse },
        },
      },
      controller.getMe.bind(controller),
    );

    app.put(
      '/api/users/me',
      {
        onRequest: [auth.required],
        schema: {
          summary: 'Update the authenticated user profile',
          tags: ['Users'],
          security: bearer,
          body: updateMeBody,
          response: { 200: profileResponse, 400: BadRequestResponse, 401: UnauthorizedResponse },
        },
      },
      controller.updateMe.bind(controller),
    );

    // Creating accounts directly and looking up other users are administrative.
    app.post(
      '/api/users',
      {
        onRequest: [auth.required, requireAdmin],
        schema: {
          summary: 'Create a user without credentials (admin)',
          tags: ['Users'],
          security: bearer,
          body: createUserBody,
          response: {
            201: userSummaryResponse,
            400: BadRequestResponse,
            401: UnauthorizedResponse,
            403: ForbiddenResponse,
            409: ConflictResponse,
          },
        },
      },
      controller.create.bind(controller),
    );

    app.get(
      '/api/users/:id',
      {
        onRequest: [auth.required, requireAdmin],
        schema: {
          summary: 'Find a user by id (admin)',
          tags: ['Users'],
          security: bearer,
          params: userIdParams,
          response: {
            200: userSummaryResponse,
            401: UnauthorizedResponse,
            403: ForbiddenResponse,
            404: NotFoundResponse,
          },
        },
      },
      controller.getById.bind(controller),
    );

    done();
  };
}

export { userRoutes };
