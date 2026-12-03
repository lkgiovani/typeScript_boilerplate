import { beforeEach, describe, expect, test } from 'bun:test';
import { AuthenticateUseCase } from '@modules/auth/application/usecases/AuthenticateUseCase';
import { ChangePasswordUseCase } from '@modules/auth/application/usecases/ChangePasswordUseCase';
import { ConfirmEmailUseCase } from '@modules/auth/application/usecases/ConfirmEmailUseCase';
import type { ClientInfo, TokensOutput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { ForgotPasswordUseCase } from '@modules/auth/application/usecases/ForgotPasswordUseCase';
import { LoginUseCase } from '@modules/auth/application/usecases/LoginUseCase';
import { LogoutUseCase } from '@modules/auth/application/usecases/LogoutUseCase';
import { RefreshTokenUseCase } from '@modules/auth/application/usecases/RefreshTokenUseCase';
import { RegisterUseCase } from '@modules/auth/application/usecases/RegisterUseCase';
import { ResendVerificationUseCase } from '@modules/auth/application/usecases/ResendVerificationUseCase';
import { ResetPasswordUseCase } from '@modules/auth/application/usecases/ResetPasswordUseCase';
import { hashToken } from '@modules/auth/domain/models/Tokens';
import { CacheTokenBlacklist } from '@modules/auth/infra/providers/CacheTokenBlacklist';
import { EmailVerificationMailer } from '@modules/auth/infra/providers/EmailVerificationMailer';
import { JwtTokenProvider } from '@modules/auth/infra/providers/JwtTokenProvider';
import { ReportedSeverity } from '@modules/security/contract/SecurityContract';
import { AccountService } from '@modules/users/application/services/AccountService';
import { User } from '@modules/users/domain/models/User';
import { ExceptionCode } from '@shared/domain/enums/ExceptionCode';
import { fakeBackgroundTasks, fakeCache, fakeEmail, fakeLogger, inlineTx } from '../../fakes';
import { InMemoryUserRepository, plainHasher } from '../users/fakes';
import {
  fakeBlockChecker,
  fakeReporter,
  InMemoryRefreshTokenRepository,
  InMemoryVerificationTokenRepository,
} from './fakes';

const client: ClientInfo = { deviceId: 'laptop', userAgent: 'bun-test', ipAddress: '127.0.0.1' };
const ada = { name: 'Ada', email: 'ada@example.com', password: 'secret123', client };

const tokens = new JwtTokenProvider({
  accessSecret: 'unit-test-access-signing-key-0123456789',
  refreshSecret: 'unit-test-refresh-signing-key-9876543210',
  accessExpiryMinutes: 15,
  refreshExpiryDays: 7,
  issuer: 'test',
});

/** The token carried by the last emailed link. */
function linkToken(email: ReturnType<typeof fakeEmail>, key: 'confirmUrl' | 'resetUrl'): string {
  const url = email.sent.at(-1)?.data[key];
  if (!url) throw new Error(`no ${key} sent`);
  return new URL(url).searchParams.get('token') ?? '';
}

function setup({ requireEmailVerification = true } = {}) {
  const users = new InMemoryUserRepository();
  const accounts = new AccountService(users, plainHasher);
  const refreshTokens = new InMemoryRefreshTokenRepository();
  const verifications = new InMemoryVerificationTokenRepository();
  const email = fakeEmail();
  const mailer = new EmailVerificationMailer(email, { baseUrl: 'http://api.test' });
  const cache = fakeCache();
  const blacklist = new CacheTokenBlacklist(cache);
  const reporter = fakeReporter();
  const logger = fakeLogger();
  const background = fakeBackgroundTasks();
  const policy = { requireEmailVerification };

  return {
    users,
    accounts,
    refreshTokens,
    verifications,
    email,
    blacklist,
    reporter,
    logger,
    background,
    register: new RegisterUseCase(accounts, tokens, refreshTokens, verifications, mailer, inlineTx, logger, policy),
    login: new LoginUseCase(accounts, fakeBlockChecker(), tokens, refreshTokens, logger, policy),
    refresh: new RefreshTokenUseCase(accounts, fakeBlockChecker(), reporter, tokens, refreshTokens, inlineTx, logger),
    logout: new LogoutUseCase(blacklist, refreshTokens),
    authenticate: new AuthenticateUseCase(tokens, blacklist, fakeBlockChecker(), accounts),
    confirm: new ConfirmEmailUseCase(verifications, accounts, inlineTx),
    forgot: new ForgotPasswordUseCase(accounts, verifications, mailer, background),
    resend: new ResendVerificationUseCase(accounts, verifications, mailer, background),
    reset: new ResetPasswordUseCase(verifications, accounts, refreshTokens, inlineTx),
    changePassword: new ChangePasswordUseCase(accounts, refreshTokens, verifications, inlineTx),
  };
}

type Setup = ReturnType<typeof setup>;

/** Registers Ada, confirms her email and signs her in. */
async function signedIn(s: Setup): Promise<TokensOutput> {
  await s.register.execute(ada);
  await s.confirm.execute({ token: linkToken(s.email, 'confirmUrl') });
  const { tokens: session } = await s.login.execute(ada);
  if (!session) throw new Error('no session');
  return session;
}

/** Changes a stored user directly, as an administrator would in the database. */
async function alterUser(s: Setup, id: number, changes: { active?: boolean; admin?: boolean }): Promise<void> {
  const user = await s.users.getById(id);
  await s.users.save(User.restore({ ...user.snapshot(), ...changes }));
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

describe('registration and email verification', () => {
  let s: Setup;

  beforeEach(() => {
    s = setup();
  });

  test('register opens no session until the email is confirmed, and emails the link', async () => {
    const session = await s.register.execute(ada);

    expect(session.account).toMatchObject({ id: 1, email: 'ada@example.com', emailVerified: false });
    expect(session.tokens).toBeNull();
    expect(s.refreshTokens.rows.size).toBe(0);
    expect(s.email.sent[0]).toMatchObject({ to: 'ada@example.com', templateName: 'confirmation' });
    expect(s.email.sent[0]?.data.confirmUrl).toMatch(/^http:\/\/api\.test\/auth\/confirm-email\?token=[a-f0-9]{64}$/);
  });

  test('with REQUIRE_EMAIL_VERIFICATION=false register opens the first session at once', async () => {
    const relaxed = setup({ requireEmailVerification: false });

    const session = await relaxed.register.execute(ada);

    expect(session.tokens?.expiresIn).toBe(15 * 60);
    expect(relaxed.refreshTokens.rows.size).toBe(1);
  });

  test('the confirmation token is stored only as its SHA-256 digest', async () => {
    await s.register.execute(ada);
    const token = linkToken(s.email, 'confirmUrl');

    expect([...s.verifications.emailTokens.keys()]).toEqual([hashToken(token)]);
    expect(JSON.stringify([...s.verifications.emailTokens.values()].map(t => t.snapshot()))).not.toContain(token);
  });

  test('login is refused until the email is confirmed, and only with the right password', async () => {
    await s.register.execute(ada);

    await expect(s.login.execute({ ...ada, password: 'wrong-password' })).rejects.toThrow('invalid credentials');
    await expect(s.login.execute(ada)).rejects.toThrow('email not verified');

    await s.confirm.execute({ token: linkToken(s.email, 'confirmUrl') });
    expect((await s.login.execute(ada)).tokens).not.toBeNull();
  });

  test('a confirmation link works once', async () => {
    await s.register.execute(ada);
    const token = linkToken(s.email, 'confirmUrl');

    await s.confirm.execute({ token });
    await expect(s.confirm.execute({ token })).rejects.toThrow('Token already used');
  });

  test('resend verification answers the same for any email and mails only unconfirmed accounts', async () => {
    await s.register.execute(ada);
    s.email.sent.length = 0;

    await s.resend.execute({ email: 'nobody@example.com' });
    await s.resend.execute({ email: 'ada@example.com' });
    await s.background.idle();

    expect(s.email.sent.map(message => message.to)).toEqual(['ada@example.com']);
    await s.confirm.execute({ token: linkToken(s.email, 'confirmUrl') });

    await s.resend.execute({ email: 'ada@example.com' });
    await s.background.idle();
    expect(s.email.sent).toHaveLength(1);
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
      { requireEmailVerification: true },
    );

    await register.execute(ada);

    expect(await accounts.get(1)).toMatchObject({ email: 'ada@example.com' });
    expect(logger.warnings[0]?.message).toBe('failed to send verification email');
  });
});

describe('sessions', () => {
  let s: Setup;

  beforeEach(() => {
    s = setup();
  });

  test('login records the last access of the account', async () => {
    await signedIn(s);

    expect((await s.accounts.get(1)).lastAccess).toBeInstanceOf(Date);
  });

  test('login of a blocked account is forbidden without telling why', async () => {
    await s.register.execute(ada);
    await s.confirm.execute({ token: linkToken(s.email, 'confirmUrl') });
    const login = new LoginUseCase(
      s.accounts,
      fakeBlockChecker({ blocked: true, reason: 'Auto-block: 5 CRITICAL activities in 1h0m0s' }),
      tokens,
      s.refreshTokens,
      s.logger,
      { requireEmailVerification: true },
    );

    const rejection = login.execute(ada);
    await expect(rejection).rejects.toThrow('account blocked');
    await expect(rejection).rejects.not.toThrow('CRITICAL');
  });

  test('a replayed refresh token revokes the family and is reported as CRITICAL', async () => {
    const first = await signedIn(s);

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

  test('a disabled account can neither refresh nor use its access token, and loses every session', async () => {
    const session = await signedIn(s);
    await alterUser(s, 1, { active: false });

    await expect(s.authenticate.execute({ accessToken: session.accessToken })).rejects.toThrow('account disabled');
    await expect(s.refresh.execute({ refreshToken: session.refreshToken, client })).rejects.toThrow('account disabled');
    expect([...s.refreshTokens.rows.values()].every(token => token.isRevoked)).toBe(true);
  });

  test('admin comes from the account, not from the token', async () => {
    const asUser = await signedIn(s);
    await alterUser(s, 1, { admin: true });

    expect(await s.authenticate.execute({ accessToken: asUser.accessToken })).toMatchObject({ admin: true });

    const asAdmin = await s.login.execute(ada);
    await alterUser(s, 1, { admin: false });
    expect(await s.authenticate.execute({ accessToken: asAdmin.tokens?.accessToken ?? '' })).toMatchObject({
      admin: false,
    });
  });

  test('logout blacklists the access token until it expires and revokes the refresh tokens', async () => {
    const session = await signedIn(s);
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
});

describe('passwords', () => {
  let s: Setup;

  beforeEach(() => {
    s = setup();
  });

  test('forgot password answers at once for any email; only a known account gets a link', async () => {
    await signedIn(s);
    s.email.sent.length = 0;

    await s.forgot.execute({ email: 'nobody@example.com' });
    await s.background.idle();
    expect(s.verifications.resetTokens.size).toBe(0);
    expect(s.email.sent).toHaveLength(0);

    await s.forgot.execute({ email: 'ada@example.com' });
    await s.background.idle();
    expect(s.email.sent.map(message => message.templateName)).toEqual(['reset_password']);
    expect([...s.verifications.resetTokens.keys()]).toEqual([hashToken(linkToken(s.email, 'resetUrl'))]);
  });

  test('a broken SMTP does not fail forgot password: the failure stays in the background', async () => {
    const users = new InMemoryUserRepository();
    const accounts = new AccountService(users, plainHasher);
    await accounts.register({ name: 'Ada', email: 'ada@example.com', password: 'secret123' });
    const background = fakeBackgroundTasks();
    const forgot = new ForgotPasswordUseCase(
      accounts,
      new InMemoryVerificationTokenRepository(),
      new EmailVerificationMailer(fakeEmail(true), { baseUrl: 'http://api.test' }),
      background,
    );

    await forgot.execute({ email: 'ada@example.com' });
    await background.idle();

    expect(background.failures).toHaveLength(1);
  });

  test('reset keeps the token when the password is rejected, then ends every session and older links', async () => {
    const session = await signedIn(s);
    await s.forgot.execute({ email: 'ada@example.com' });
    await s.background.idle();
    const older = linkToken(s.email, 'resetUrl');
    await s.forgot.execute({ email: 'ada@example.com' });
    await s.background.idle();
    const latest = linkToken(s.email, 'resetUrl');

    await expect(s.reset.execute({ token: latest, newPassword: 'short' })).rejects.toThrow(
      expect.objectContaining({ code: ExceptionCode.InvalidArgument }),
    );
    await expect(s.reset.execute({ token: 'unknown', newPassword: 'new-secret' })).rejects.toThrow(
      'Invalid or expired token',
    );

    await s.reset.execute({ token: latest, newPassword: 'new-secret' });

    await expect(s.refresh.execute({ refreshToken: session.refreshToken, client })).rejects.toThrow(
      'refresh token has been revoked',
    );
    await expect(s.reset.execute({ token: older, newPassword: 'other-secret' })).rejects.toThrow('Token already used');
    expect((await s.login.execute({ ...ada, password: 'new-secret' })).tokens).not.toBeNull();
  });

  test('change password ends every session and spends pending reset links', async () => {
    const session = await signedIn(s);
    await s.forgot.execute({ email: 'ada@example.com' });
    await s.background.idle();
    const pendingReset = linkToken(s.email, 'resetUrl');

    await s.changePassword.execute({ userId: 1, currentPassword: 'secret123', newPassword: 'new-secret' });

    await expect(s.refresh.execute({ refreshToken: session.refreshToken, client })).rejects.toThrow(
      'refresh token has been revoked',
    );
    await expect(s.reset.execute({ token: pendingReset, newPassword: 'other-secret' })).rejects.toThrow(
      'Token already used',
    );
  });
});
