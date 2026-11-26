import type { AuthController } from '@modules/auth/infra/http/controller/AuthController';
import {
  changePasswordBody,
  confirmEmailBody,
  confirmEmailQuery,
  forgotPasswordBody,
  loginBody,
  refreshBody,
  refreshResponse,
  registerBody,
  resetPasswordBody,
  sessionResponse,
} from '@modules/auth/infra/http/schemas/authSchemas';
import type { Authenticator } from '@shared/infra/http/auth/httpAuth';
import {
  BadRequestResponse,
  ConflictResponse,
  ForbiddenResponse,
  GoneResponse,
  MessageResponse,
  NotFoundResponse,
  PreconditionFailedResponse,
  UnauthorizedResponse,
} from '@shared/infra/http/schemas/errorSchemas';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';

const tags = ['Auth'];
const cookieModeNote = 'Send `X-Auth-Mode: cookie` to receive the tokens in httpOnly cookies instead of the body.';

/** Public: register, login, refresh, confirm-email, forgot/reset password. Authenticated: logout, change-password. */
function authRoutes(controller: AuthController, auth: Authenticator): FastifyPluginCallbackZod {
  return (app, _options, done) => {
    app.post(
      '/auth/register',
      {
        schema: {
          summary: 'Register a local account and open its first session',
          description: cookieModeNote,
          tags,
          body: registerBody,
          response: { 201: sessionResponse, 400: BadRequestResponse, 409: ConflictResponse },
        },
      },
      controller.register.bind(controller),
    );

    app.post(
      '/auth/login',
      {
        schema: {
          summary: 'Sign in: returns an access token and a refresh token',
          description: cookieModeNote,
          tags,
          body: loginBody,
          response: {
            200: sessionResponse,
            400: BadRequestResponse,
            401: UnauthorizedResponse,
            403: ForbiddenResponse,
          },
        },
      },
      controller.login.bind(controller),
    );

    app.post(
      '/auth/refresh',
      {
        schema: {
          summary: 'Exchange a refresh token for a new pair (rotation with theft detection)',
          description: 'The token comes from the body or from the `refresh_token` cookie.',
          tags,
          body: refreshBody,
          response: {
            200: refreshResponse,
            400: BadRequestResponse,
            401: UnauthorizedResponse,
            403: ForbiddenResponse,
          },
        },
      },
      controller.refresh.bind(controller),
    );

    app.post(
      '/auth/confirm-email',
      {
        schema: {
          summary: 'Confirm the account email with the emailed token',
          tags,
          body: confirmEmailBody,
          querystring: confirmEmailQuery,
          response: {
            200: MessageResponse,
            400: BadRequestResponse,
            404: NotFoundResponse,
            409: ConflictResponse,
            410: GoneResponse,
          },
        },
      },
      controller.confirmEmail.bind(controller),
    );

    app.get(
      '/auth/confirm-email',
      {
        schema: {
          summary: 'Confirm the account email (link sent by email)',
          tags,
          querystring: confirmEmailQuery,
          response: {
            200: MessageResponse,
            400: BadRequestResponse,
            404: NotFoundResponse,
            409: ConflictResponse,
            410: GoneResponse,
          },
        },
      },
      controller.confirmEmailLink.bind(controller),
    );

    app.post(
      '/auth/forgot-password',
      {
        schema: {
          summary: 'Email a password reset link (always 200, even for unknown emails)',
          tags,
          body: forgotPasswordBody,
          response: { 200: MessageResponse, 400: BadRequestResponse },
        },
      },
      controller.forgotPassword.bind(controller),
    );

    app.post(
      '/auth/reset-password',
      {
        schema: {
          summary: 'Set a new password with the emailed reset token',
          tags,
          body: resetPasswordBody,
          response: {
            200: MessageResponse,
            400: BadRequestResponse,
            404: NotFoundResponse,
            409: ConflictResponse,
            410: GoneResponse,
          },
        },
      },
      controller.resetPassword.bind(controller),
    );

    app.post(
      '/auth/logout',
      {
        onRequest: [auth.required],
        schema: {
          summary: 'Revoke the current access token and every refresh token of the user',
          tags,
          security: [{ bearerAuth: [] }],
          response: { 200: MessageResponse, 401: UnauthorizedResponse },
        },
      },
      controller.logout.bind(controller),
    );

    app.put(
      '/auth/change-password',
      {
        onRequest: [auth.required],
        schema: {
          summary: 'Change the password of the authenticated user',
          tags,
          security: [{ bearerAuth: [] }],
          body: changePasswordBody,
          response: {
            200: MessageResponse,
            400: BadRequestResponse,
            401: UnauthorizedResponse,
            412: PreconditionFailedResponse,
          },
        },
      },
      controller.changePassword.bind(controller),
    );

    done();
  };
}

export { authRoutes };
