import type {
  ChangePasswordInput,
  ClientInfo,
  ConfirmEmailInput,
  ForgotPasswordInput,
  LoginInput,
  LogoutInput,
  RefreshTokenInput,
  RegisterInput,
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
import { presentTokenPair, presentUser } from '@modules/auth/infra/http/presenters/authPresenter';
import type {
  changePasswordBody,
  confirmEmailBody,
  confirmEmailQuery,
  forgotPasswordBody,
  loginBody,
  RefreshResponse,
  refreshBody,
  registerBody,
  resetPasswordBody,
  SessionResponse,
} from '@modules/auth/infra/http/schemas/authSchemas';
import type { UseCase } from '@shared/application/UseCase';
import { trace } from '@shared/infra/decorators/trace';
import { requirePrincipal } from '@shared/infra/http/auth/httpAuth';
import type { TypedRequest } from '@shared/infra/http/types';
import type { FastifyReply, FastifyRequest } from 'fastify';

/** The calling device: body `device_id`, then the `X-Device-ID` header. */
function clientInfo(request: FastifyRequest, bodyDeviceId: string | undefined): ClientInfo {
  const header = request.headers['x-device-id'];
  return {
    deviceId: bodyDeviceId || (typeof header === 'string' ? header : ''),
    userAgent: request.headers['user-agent'] ?? '',
    ipAddress: request.ip,
  };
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

  /** POST /auth/refresh. The token comes from the body or, in cookie mode, from the refresh_token cookie. */
  @trace()
  async refresh(request: TypedRequest<{ body: typeof refreshBody }>, reply: FastifyReply) {
    const refreshToken = request.body?.refresh_token || refreshTokenCookie(request) || '';
    const tokens = await this.refreshTokenUseCase.execute({
      refreshToken,
      client: clientInfo(request, request.body?.device_id),
    });

    if (isCookieMode(request)) {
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

  /** POST /auth/confirm-email: token in the body, or in the query string. */
  @trace()
  async confirmEmail(
    request: TypedRequest<{ body: typeof confirmEmailBody; querystring: typeof confirmEmailQuery }>,
    reply: FastifyReply,
  ) {
    await this.confirmEmailUseCase.execute({ token: request.body?.token || request.query.token || '' });
    return reply.send({ message: 'email confirmed' });
  }

  /** GET /auth/confirm-email?token=...: the link sent by email. */
  @trace()
  async confirmEmailLink(request: TypedRequest<{ querystring: typeof confirmEmailQuery }>, reply: FastifyReply) {
    await this.confirmEmailUseCase.execute({ token: request.query.token ?? '' });
    return reply.send({ message: 'email confirmed' });
  }

  /** POST /auth/forgot-password */
  @trace()
  async forgotPassword(request: TypedRequest<{ body: typeof forgotPasswordBody }>, reply: FastifyReply) {
    await this.forgotPasswordUseCase.execute({ email: request.body.email });
    return reply.send({ message: 'if the email exists, a reset link has been sent' });
  }

  /** POST /auth/reset-password */
  @trace()
  async resetPassword(request: TypedRequest<{ body: typeof resetPasswordBody }>, reply: FastifyReply) {
    await this.resetPasswordUseCase.execute({ token: request.body.token, newPassword: request.body.new_password });
    return reply.send({ message: 'password reset' });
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

  /** Delivers the tokens in cookies (cookie mode) or in the body. */
  private respondSession(request: FastifyRequest, reply: FastifyReply, status: 200 | 201, session: SessionOutput) {
    const user = presentUser(session.account);

    if (isCookieMode(request)) {
      setAuthCookies(reply, session.tokens, this.cookies);
      return reply.status(status).send({ user } satisfies SessionResponse);
    }
    return reply.status(status).send({ user, token_pair: presentTokenPair(session.tokens) } satisfies SessionResponse);
  }
}

export { AuthController };
