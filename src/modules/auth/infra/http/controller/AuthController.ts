import type {
  ChangePasswordInput,
  ClientInfo,
  ConfirmEmailInput,
  ForgotPasswordInput,
  LoginInput,
  LogoutInput,
  RefreshTokenInput,
  RegisterInput,
  ResendVerificationInput,
  ResetPasswordInput,
  SessionOutput,
  TokensOutput,
} from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { AuthErrors } from '@modules/auth/domain/errors';
import {
  clearAuthCookies,
  isCookieMode,
  refreshTokenCookie,
  type SessionCookieConfig,
  setAuthCookies,
} from '@modules/auth/infra/http/cookies';
import { confirmEmailPage, isLinkToken, messagePage, resetPasswordPage } from '@modules/auth/infra/http/pages';
import { presentTokenPair, presentUser } from '@modules/auth/infra/http/presenters/authPresenter';
import type {
  changePasswordBody,
  confirmEmailBody,
  confirmEmailQuery,
  forgotPasswordBody,
  linkTokenQuery,
  loginBody,
  RefreshResponse,
  refreshBody,
  registerBody,
  resendVerificationBody,
  resetPasswordBody,
  SessionResponse,
} from '@modules/auth/infra/http/schemas/authSchemas';
import type { UseCase } from '@shared/application/UseCase';
import { BaseException } from '@shared/domain/exceptions/BaseException';
import { trace } from '@shared/infra/decorators/trace';
import { requirePrincipal } from '@shared/infra/http/auth/httpAuth';
import { ExceptionHttpMapper } from '@shared/infra/http/mappers/ExceptionHttpMapper';
import type { TypedRequest } from '@shared/infra/http/types';
import type { FastifyReply, FastifyRequest } from 'fastify';

/** The same answer whatever the account state, so the endpoint cannot tell which emails are registered. */
const RESET_LINK_SENT = 'if the email exists, a reset link has been sent';
const CONFIRMATION_LINK_SENT = 'if the account exists and is not confirmed yet, a confirmation link has been sent';

/** The calling device: body `device_id`, then the `X-Device-ID` header. */
function clientInfo(request: FastifyRequest, bodyDeviceId: string | undefined): ClientInfo {
  const header = request.headers['x-device-id'];
  return {
    deviceId: bodyDeviceId || (typeof header === 'string' ? header : ''),
    userAgent: request.headers['user-agent'] ?? '',
    ipAddress: request.ip,
  };
}

/** Posted by the HTML pages of the emailed links (pages.ts), not by API clients. */
function isFormPost(request: FastifyRequest): boolean {
  return request.headers['content-type']?.startsWith('application/x-www-form-urlencoded') ?? false;
}

function sendPage(reply: FastifyReply, status: number, html: string) {
  // The pages carry single-use tokens: no cache may keep them.
  return reply.status(status).header('cache-control', 'no-store').type('text/html; charset=utf-8').send(html);
}

/** Translates HTTP requests into auth use case calls. */
class AuthController {
  constructor(
    private readonly registerUseCase: UseCase<RegisterInput, SessionOutput>,
    private readonly loginUseCase: UseCase<LoginInput, SessionOutput>,
    private readonly refreshTokenUseCase: UseCase<RefreshTokenInput, TokensOutput>,
    private readonly logoutUseCase: UseCase<LogoutInput, void>,
    private readonly confirmEmailUseCase: UseCase<ConfirmEmailInput, void>,
    private readonly forgotPasswordUseCase: UseCase<ForgotPasswordInput, void>,
    private readonly resetPasswordUseCase: UseCase<ResetPasswordInput, void>,
    private readonly changePasswordUseCase: UseCase<ChangePasswordInput, void>,
    private readonly resendVerificationUseCase: UseCase<ResendVerificationInput, void>,
    private readonly cookies: SessionCookieConfig,
  ) {}

  /** POST /auth/register */
  @trace()
  async register(request: TypedRequest<{ body: typeof registerBody }>, reply: FastifyReply) {
    const { name, email, password, device_id } = request.body;
    const session = await this.registerUseCase.execute({
      name,
      email,
      password,
      client: clientInfo(request, device_id),
    });
    return this.respondSession(request, reply, 201, session);
  }

  /** POST /auth/login */
  @trace()
  async login(request: TypedRequest<{ body: typeof loginBody }>, reply: FastifyReply) {
    const { email, password, device_id } = request.body;
    const session = await this.loginUseCase.execute({ email, password, client: clientInfo(request, device_id) });
    return this.respondSession(request, reply, 200, session);
  }

  /**
   * POST /auth/refresh. A token read from the refresh_token cookie is answered with cookies only: a
   * web session never sees its tokens in a response body, whatever headers the request carries.
   */
  @trace()
  async refresh(request: TypedRequest<{ body: typeof refreshBody }>, reply: FastifyReply) {
    const bodyToken = request.body?.refresh_token ?? '';
    const cookieToken = bodyToken ? '' : (refreshTokenCookie(request) ?? '');
    const tokens = await this.refreshTokenUseCase.execute({
      refreshToken: bodyToken || cookieToken,
      client: clientInfo(request, request.body?.device_id),
    });

    if (cookieToken || isCookieMode(request)) {
      setAuthCookies(reply, tokens, this.cookies);
      return reply.send({ message: 'tokens refreshed' } satisfies RefreshResponse);
    }
    return reply.send({ token_pair: presentTokenPair(tokens) } satisfies RefreshResponse);
  }

  /** POST /auth/logout (authenticated) */
  @trace()
  async logout(request: FastifyRequest, reply: FastifyReply) {
    const principal = requirePrincipal(request);
    if (!principal.tokenId) throw AuthErrors.missingTokenIdentity();

    await this.logoutUseCase.execute({
      userId: principal.userId,
      tokenId: principal.tokenId,
      tokenExpiresAt: principal.tokenExpiresAt,
    });

    clearAuthCookies(reply);
    return reply.send({ message: 'logged out successfully' });
  }

  /** GET /auth/confirm-email?token=...: the emailed link. Shows a confirmation form; changes nothing. */
  @trace()
  async confirmEmailLink(request: TypedRequest<{ querystring: typeof linkTokenQuery }>, reply: FastifyReply) {
    const { token } = request.query;
    if (!isLinkToken(token)) return sendPage(reply, 400, messagePage('Invalid link', 'This link is not valid.'));
    return sendPage(reply, 200, confirmEmailPage(token));
  }

  /** POST /auth/confirm-email: token in the body (JSON or the form of the link page), or in the query string. */
  @trace()
  async confirmEmail(
    request: TypedRequest<{ body: typeof confirmEmailBody; querystring: typeof confirmEmailQuery }>,
    reply: FastifyReply,
  ) {
    const token = request.body?.token || request.query.token || '';
    if (!isFormPost(request)) {
      await this.confirmEmailUseCase.execute({ token });
      return reply.send({ message: 'email confirmed' });
    }

    return this.respondForm(reply, 'Email confirmed', 'You can now sign in.', () =>
      this.confirmEmailUseCase.execute({ token }),
    );
  }

  /** POST /auth/resend-verification */
  @trace()
  async resendVerification(request: TypedRequest<{ body: typeof resendVerificationBody }>, reply: FastifyReply) {
    await this.resendVerificationUseCase.execute({ email: request.body.email });
    return reply.send({ message: CONFIRMATION_LINK_SENT });
  }

  /** POST /auth/forgot-password */
  @trace()
  async forgotPassword(request: TypedRequest<{ body: typeof forgotPasswordBody }>, reply: FastifyReply) {
    await this.forgotPasswordUseCase.execute({ email: request.body.email });
    return reply.send({ message: RESET_LINK_SENT });
  }

  /** GET /auth/reset-password?token=...: the emailed link. Shows the form that asks for the new password. */
  @trace()
  async resetPasswordLink(request: TypedRequest<{ querystring: typeof linkTokenQuery }>, reply: FastifyReply) {
    const { token } = request.query;
    if (!isLinkToken(token)) return sendPage(reply, 400, messagePage('Invalid link', 'This link is not valid.'));
    return sendPage(reply, 200, resetPasswordPage(token));
  }

  /** POST /auth/reset-password: JSON from API clients, or the form of the link page. */
  @trace()
  async resetPassword(request: TypedRequest<{ body: typeof resetPasswordBody }>, reply: FastifyReply) {
    const input = { token: request.body.token, newPassword: request.body.new_password };
    if (!isFormPost(request)) {
      await this.resetPasswordUseCase.execute(input);
      return reply.send({ message: 'password reset' });
    }

    return this.respondForm(reply, 'Password changed', 'Sign in with your new password.', () =>
      this.resetPasswordUseCase.execute(input),
    );
  }

  /** PUT /auth/change-password (authenticated) */
  @trace()
  async changePassword(request: TypedRequest<{ body: typeof changePasswordBody }>, reply: FastifyReply) {
    const principal = requirePrincipal(request);
    await this.changePasswordUseCase.execute({
      userId: principal.userId,
      currentPassword: request.body.current_password,
      newPassword: request.body.new_password,
    });
    return reply.send({ message: 'password changed' });
  }

  /** Delivers the tokens in cookies (cookie mode) or in the body. No tokens while the email is unconfirmed. */
  private respondSession(request: FastifyRequest, reply: FastifyReply, status: 200 | 201, session: SessionOutput) {
    const user = presentUser(session.account);
    if (!session.tokens) return reply.status(status).send({ user } satisfies SessionResponse);

    if (isCookieMode(request)) {
      setAuthCookies(reply, session.tokens, this.cookies);
      return reply.status(status).send({ user } satisfies SessionResponse);
    }
    return reply.status(status).send({ user, token_pair: presentTokenPair(session.tokens) } satisfies SessionResponse);
  }

  /** Runs the action of a link page and answers with a page. Unexpected failures go to the error handler. */
  private async respondForm(reply: FastifyReply, title: string, message: string, action: () => Promise<void>) {
    try {
      await action();
    } catch (error) {
      if (!(error instanceof BaseException) || error.reportable) throw error;
      return sendPage(reply, ExceptionHttpMapper.toHttp(error.code).status, messagePage('Not done', error.message));
    }
    return sendPage(reply, 200, messagePage(title, message));
  }
}

export { AuthController };
