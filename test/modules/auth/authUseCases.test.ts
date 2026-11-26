import { beforeEach, describe, expect, test } from 'bun:test';
import { AuthenticateUseCase } from '@modules/auth/application/usecases/AuthenticateUseCase';
import type { ClientInfo } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { ForgotPasswordUseCase } from '@modules/auth/application/usecases/ForgotPasswordUseCase';
import { LoginUseCase } from '@modules/auth/application/usecases/LoginUseCase';
import { LogoutUseCase } from '@modules/auth/application/usecases/LogoutUseCase';
import { RefreshTokenUseCase } from '@modules/auth/application/usecases/RefreshTokenUseCase';
import { RegisterUseCase } from '@modules/auth/application/usecases/RegisterUseCase';
import { ResetPasswordUseCase } from '@modules/auth/application/usecases/ResetPasswordUseCase';
import { CacheTokenBlacklist } from '@modules/auth/infra/providers/CacheTokenBlacklist';
import { EmailVerificationMailer } from '@modules/auth/infra/providers/EmailVerificationMailer';
import { JwtTokenProvider } from '@modules/auth/infra/providers/JwtTokenProvider';
import { ReportedSeverity } from '@modules/security/contract/SecurityContract';
import { AccountService } from '@modules/users/application/services/AccountService';
import { ExceptionCode } from '@shared/domain/enums/ExceptionCode';
import { fakeCache, fakeEmail, fakeLogger, inlineTx } from '../../fakes';
import { InMemoryUserRepository, plainHasher } from '../users/fakes';
import {
  fakeBlockChecker,
  fakeReporter,
  InMemoryRefreshTokenRepository,
  InMemoryVerificationTokenRepository,
} from './fakes';

const client: ClientInfo = { deviceId: 'laptop', userAgent: 'bun-test', ipAddress: '127.0.0.1' };

const tokens = new JwtTokenProvider({
  accessSecret: 'access-secret-with-at-least-32-characters',
  refreshSecret: 'refresh-secret-with-at-least-32-characters',
  accessExpiryMinutes: 15,
  refreshExpiryDays: 7,
  issuer: 'test',
});

function setup() {
  const accounts = new AccountService(new InMemoryUserRepository(), plainHasher);
  const refreshTokens = new InMemoryRefreshTokenRepository();
  const verifications = new InMemoryVerificationTokenRepository();
  const email = fakeEmail();
  const mailer = new EmailVerificationMailer(email, { baseUrl: 'http://api.test' });
  const cache = fakeCache();
  const blacklist = new CacheTokenBlacklist(cache);
  const reporter = fakeReporter();
  const logger = fakeLogger();

  return {
    accounts,
    refreshTokens,
    verifications,
    email,
    blacklist,
    reporter,
    logger,
    register: new RegisterUseCase(accounts, tokens, refreshTokens, verifications, mailer, inlineTx, logger),
    login: new LoginUseCase(accounts, fakeBlockChecker(), tokens, refreshTokens, logger),
    refresh: new RefreshTokenUseCase(accounts, fakeBlockChecker(), reporter, tokens, refreshTokens, inlineTx, logger),
    logout: new LogoutUseCase(blacklist, refreshTokens),
    authenticate: new AuthenticateUseCase(tokens, blacklist, fakeBlockChecker()),
  };
}

describe('JwtTokenProvider', () => {
  test('access and refresh tokens round-trip and are not interchangeable', () => {
    const issued = tokens.issue({ userId: 7, email: 'ada@example.com', admin: true, emailVerified: false });

    expect(tokens.validateAccessToken(issued.accessToken)).toMatchObject({ userId: 7, admin: true });
    expect(tokens.validateRefreshToken(issued.refreshToken)).toEqual({ userId: 7, tokenId: issued.refreshTokenId });
    expect(() => tokens.validateAccessToken(issued.refreshToken)).toThrow();
    expect(() => tokens.validateRefreshToken(issued.accessToken)).toThrow();
  });
});

describe('auth use cases', () => {
  let s: ReturnType<typeof setup>;

  beforeEach(() => {
    s = setup();
  });

  test('register opens a session and emails the confirmation link', async () => {
    const session = await s.register.execute({ name: 'Ada', email: 'ada@example.com', password: 'secret123', client });

    expect(session.account).toMatchObject({ id: 1, email: 'ada@example.com' });
    expect(session.tokens.expiresIn).toBe(15 * 60);
    expect(s.refreshTokens.rows.size).toBe(1);
    expect(s.verifications.emailTokens.size).toBe(1);
    expect(s.email.sent[0]).toMatchObject({ to: 'ada@example.com', templateName: 'confirmation' });
    expect(s.email.sent[0]?.data.confirmUrl).toMatch(/^http:\/\/api\.test\/auth\/confirm-email\?token=[a-f0-9]{64}$/);
  });

  test('a broken SMTP does not undo the registration', async () => {
    const accounts = new AccountService(new InMemoryUserRepository(), plainHasher);
    const logger = fakeLogger();
    const register = new RegisterUseCase(
      accounts,
      tokens,
      new InMemoryRefreshTokenRepository(),
      new InMemoryVerificationTokenRepository(),
      new EmailVerificationMailer(fakeEmail(true), { baseUrl: 'http://api.test' }),
      inlineTx,
      logger,
    );

    await register.execute({ name: 'Ada', email: 'ada@example.com', password: 'secret123', client });

    expect(await accounts.get(1)).toMatchObject({ email: 'ada@example.com' });
    expect(logger.warnings[0]?.message).toBe('failed to send verification email');
  });

  test('login records the last access of the account', async () => {
    await s.register.execute({ name: 'Ada', email: 'ada@example.com', password: 'secret123', client });

    await s.login.execute({ email: 'ada@example.com', password: 'secret123', client });

    expect((await s.accounts.get(1)).lastAccess).toBeInstanceOf(Date);
  });

  test('login of a blocked account is forbidden', async () => {
    await s.register.execute({ name: 'Ada', email: 'ada@example.com', password: 'secret123', client });
    const login = new LoginUseCase(
      s.accounts,
      fakeBlockChecker({ blocked: true, reason: 'Auto-block' }),
      tokens,
      s.refreshTokens,
      s.logger,
    );

    await expect(login.execute({ email: 'ada@example.com', password: 'secret123', client })).rejects.toThrow(
      'account blocked: Auto-block',
    );
  });

  test('a replayed refresh token revokes the family and is reported as CRITICAL', async () => {
    const { tokens: first } = await s.register.execute({
      name: 'Ada',
      email: 'ada@example.com',
      password: 'secret123',
      client,
    });

    const second = await s.refresh.execute({ refreshToken: first.refreshToken, client });
    await expect(s.refresh.execute({ refreshToken: first.refreshToken, client })).rejects.toThrow(
      'token reuse detected',
    );

    expect([...s.refreshTokens.rows.values()].every(token => token.isRevoked)).toBe(true);
    expect(s.reporter.reported).toEqual([
      expect.objectContaining({ userId: 1, severity: ReportedSeverity.Critical, endpoint: 'auth.refresh_token' }),
    ]);
    await expect(s.refresh.execute({ refreshToken: second.refreshToken, client })).rejects.toThrow(
      'refresh token has been revoked',
    );
  });

  test('logout blacklists the access token until it expires and revokes the refresh tokens', async () => {
    const { tokens: session } = await s.register.execute({
      name: 'Ada',
      email: 'ada@example.com',
      password: 'secret123',
      client,
    });
    const claims = await s.authenticate.execute({ accessToken: session.accessToken });

    await s.logout.execute({ userId: 1, tokenId: claims.tokenId, tokenExpiresAt: claims.expiresAt });

    await expect(s.authenticate.execute({ accessToken: session.accessToken })).rejects.toThrow(
      'token has been revoked',
    );
    await expect(s.refresh.execute({ refreshToken: session.refreshToken, client })).rejects.toThrow(
      'refresh token has been revoked',
    );
  });

  test('authenticate rejects missing and malformed tokens', async () => {
    await expect(s.authenticate.execute({ accessToken: '' })).rejects.toThrow('missing authentication token');
    await expect(s.authenticate.execute({ accessToken: 'not-a-jwt' })).rejects.toThrow('invalid or expired token');
  });

  test('forgot password is silent for unknown emails; reset keeps the token when the password is rejected', async () => {
    await s.register.execute({ name: 'Ada', email: 'ada@example.com', password: 'secret123', client });
    const mailer = new EmailVerificationMailer(s.email, { baseUrl: 'http://api.test' });
    const forgot = new ForgotPasswordUseCase(s.accounts, s.verifications, mailer);
    const reset = new ResetPasswordUseCase(s.verifications, s.accounts, inlineTx);

    await forgot.execute({ email: 'nobody@example.com' });
    expect(s.verifications.resetTokens.size).toBe(0);

    await forgot.execute({ email: 'ada@example.com' });
    const [token] = s.verifications.resetTokens.keys();
    if (!token) throw new Error('reset token not stored');

    await expect(reset.execute({ token, newPassword: 'short' })).rejects.toThrow(
      expect.objectContaining({ code: ExceptionCode.InvalidArgument }),
    );
    await expect(reset.execute({ token: 'unknown', newPassword: 'new-secret' })).rejects.toThrow(
      'Invalid or expired token',
    );
  });
});
