import type { AuthController } from '@modules/auth/infra/http/controller/AuthController';
import {
  changePasswordBody,
  confirmEmailBody,
  confirmEmailQuery,
  forgotPasswordBody,
  linkTokenQuery,
  loginBody,
  refreshBody,
  refreshResponse,
  registerBody,
  resendVerificationBody,
  resetPasswordBody,
  sessionResponse,
} from '@modules/auth/infra/http/schemas/authSchemas';
import { type Authenticator, principalOf } from '@shared/infra/http/auth/httpAuth';
import { accountRateLimit, type CredentialRateLimits, ipRateLimit } from '@shared/infra/http/rateLimit/limits';
import {
  BadRequestResponse,
  ConflictResponse,
  ForbiddenResponse,
  GoneResponse,
  MessageResponse,
  NotFoundResponse,
  PreconditionFailedResponse,
  TooManyRequestsResponse,
  UnauthorizedResponse,
} from '@shared/infra/http/schemas/errorSchemas';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';

const tags = ['Auth'];
const cookieModeNote = 'Send `X-Auth-Mode: cookie` to receive the tokens in httpOnly cookies instead of the body.';
const FORM_BODY_LIMIT_BYTES = 4096;

/** The normalized email of a credential request (body already validated by the route schema). */
function emailOf(request: FastifyRequest): string | undefined {
  const body = request.body as { email?: unknown } | null | undefined;
  return typeof body?.email === 'string' && body.email !== '' ? body.email : undefined;
}

function userOf(request: FastifyRequest): string | undefined {
  const principal = principalOf(request);
  return principal ? String(principal.userId) : undefined;
}

/**
 * Public: register, login, refresh, confirm-email, resend-verification, forgot/reset password.
 * Authenticated: logout, change-password. Every route that takes a credential has a strict per-IP
 * limit and, where the request names an account, a per-account limit.
 */
function authRoutes(
  controller: AuthController,
  auth: Authenticator,
  limits: CredentialRateLimits,
): FastifyPluginCallbackZod {
  return (app, _options, done) => {
    const strict = ipRateLimit(limits.ip);
    const perAccount = (scope: string, accountOf: (request: FastifyRequest) => string | undefined) =>
      accountRateLimit(app, scope, limits.account, accountOf);

    app.post(
      '/auth/register',
      {
        config: strict,
        schema: {
          summary: 'Register a local account and send the email confirmation link',
          description: `${cookieModeNote} No session is opened until the email is confirmed (REQUIRE_EMAIL_VERIFICATION).`,
          tags,
          body: registerBody,
          response: {
            201: sessionResponse,
            400: BadRequestResponse,
            409: ConflictResponse,
            429: TooManyRequestsResponse,
          },
        },
      },
      controller.register.bind(controller),
    );

    app.post(
      '/auth/login',
      {
        config: strict,
        preHandler: [perAccount('login', emailOf)],
        schema: {
          summary: 'Sign in: returns an access token and a refresh token',
          description: `${cookieModeNote} 403 \`email not verified\` until the account email is confirmed.`,
          tags,
          body: loginBody,
          response: {
            200: sessionResponse,
            400: BadRequestResponse,
            401: UnauthorizedResponse,
            403: ForbiddenResponse,
            429: TooManyRequestsResponse,
          },
        },
      },
      controller.login.bind(controller),
    );

    app.post(
      '/auth/refresh',
      {
        config: strict,
        schema: {
          summary: 'Exchange a refresh token for a new pair (rotation with theft detection)',
          description:
            'The token comes from the body or from the `refresh_token` cookie. A token from the cookie is answered with cookies only.',
          tags,
          body: refreshBody,
          response: {
            200: refreshResponse,
            400: BadRequestResponse,
            401: UnauthorizedResponse,
            403: ForbiddenResponse,
            429: TooManyRequestsResponse,
          },
        },
      },
      controller.refresh.bind(controller),
    );

    app.get(
      '/auth/confirm-email',
      {
        schema: {
          summary: 'Landing page of the emailed confirmation link (HTML form; changes nothing)',
          tags,
          querystring: linkTokenQuery,
        },
      },
      controller.confirmEmailLink.bind(controller),
    );

    app.get(
      '/auth/reset-password',
      {
        schema: {
          summary: 'Landing page of the emailed reset link (HTML form that asks for the new password)',
          tags,
          querystring: linkTokenQuery,
        },
      },
      controller.resetPasswordLink.bind(controller),
    );

    app.post(
      '/auth/resend-verification',
      {
        config: strict,
        preHandler: [perAccount('resend_verification', emailOf)],
        schema: {
          summary: 'Email a new confirmation link (always 200, whatever the account state)',
          tags,
          body: resendVerificationBody,
          response: { 200: MessageResponse, 400: BadRequestResponse, 429: TooManyRequestsResponse },
        },
      },
      controller.resendVerification.bind(controller),
    );

    app.post(
      '/auth/forgot-password',
      {
        config: strict,
        preHandler: [perAccount('forgot_password', emailOf)],
        schema: {
          summary: 'Email a password reset link (always 200, even for unknown emails)',
          tags,
          body: forgotPasswordBody,
          response: { 200: MessageResponse, 400: BadRequestResponse, 429: TooManyRequestsResponse },
        },
      },
      controller.forgotPassword.bind(controller),
    );

    // The two actions of the link pages also accept the HTML form encoding. Only these two: an API
    // route that accepted forms could be submitted by any web page.
    app.register((forms, _formOptions, formsDone) => {
      forms.addContentTypeParser(
        'application/x-www-form-urlencoded',
        { parseAs: 'string', bodyLimit: FORM_BODY_LIMIT_BYTES },
        (_request, body, parsed) => {
          parsed(null, Object.fromEntries(new URLSearchParams(String(body))));
        },
      );

      forms.post(
        '/auth/confirm-email',
        {
          config: strict,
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
              429: TooManyRequestsResponse,
            },
          },
        },
        controller.confirmEmail.bind(controller),
      );

      forms.post(
        '/auth/reset-password',
        {
          config: strict,
          schema: {
            summary: 'Set a new password with the emailed reset token (ends every session of the user)',
            tags,
            body: resetPasswordBody,
            response: {
              200: MessageResponse,
              400: BadRequestResponse,
              404: NotFoundResponse,
              409: ConflictResponse,
              410: GoneResponse,
              429: TooManyRequestsResponse,
            },
          },
        },
        controller.resetPassword.bind(controller),
      );

      formsDone();
    });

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
        config: strict,
        preHandler: [perAccount('change_password', userOf)],
        schema: {
          summary: 'Change the password of the authenticated user (ends every session of the user)',
          tags,
          security: [{ bearerAuth: [] }],
          body: changePasswordBody,
          response: {
            200: MessageResponse,
            400: BadRequestResponse,
            401: UnauthorizedResponse,
            412: PreconditionFailedResponse,
            429: TooManyRequestsResponse,
          },
        },
      },
      controller.changePassword.bind(controller),
    );

    done();
  };
}

export { authRoutes };
