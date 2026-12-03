import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { createHash } from 'node:crypto';
import { SHARED_DEPENDENCIES } from '@shared/token';
import { fakeCache } from '../../fakes';
import { makeTestApp, startDatabase } from '../../support/app';
import type { TestDatabase } from '../../support/database';

// Real Postgres (PGlite + /migrations) behind the real auth, users and security modules.
// Ports the scenarios of the Go integration tests (auth, account lifecycle, regression).

let db: TestDatabase;
let t: ReturnType<typeof makeTestApp>;

beforeAll(async () => {
  db = await startDatabase();
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.reset();
  t = makeTestApp({ dataSource: db.dataSource });
});

type User = { id: number; email: string; email_verified: boolean; last_access?: string };
type Session = {
  user: User;
  token_pair: { access_token: string; refresh_token: string; expires_in: number };
};

const PASSWORD = 'password123';
const FORM = { 'content-type': 'application/x-www-form-urlencoded' };

function post(url: string, payload?: object, headers: Record<string, string> = {}) {
  return t.app.inject({ method: 'POST', url, payload, headers });
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

/** The `token` query parameter of the link in the last email sent to `email`. */
function tokenFromEmail(email: string, key: 'confirmUrl' | 'resetUrl'): string {
  const link = t.email.sent.filter(message => message.to === email).at(-1)?.data[key];
  if (!link) throw new Error(`no ${key} sent to ${email}`);
  return new URL(link).searchParams.get('token') ?? '';
}

async function register(name: string, email: string, password = PASSWORD): Promise<User> {
  const response = await post('/auth/register', { name, email, password });
  expect(response.statusCode).toBe(201);
  return response.json<{ user: User }>().user;
}

async function confirm(email: string): Promise<void> {
  const response = await post('/auth/confirm-email', { token: tokenFromEmail(email, 'confirmUrl') });
  expect(response.statusCode).toBe(200);
}

async function login(email: string, password = PASSWORD): Promise<Session> {
  const response = await post('/auth/login', { email, password });
  expect(response.statusCode).toBe(200);
  return response.json<Session>();
}

/** Register, confirm the email, sign in. */
async function signUp(name: string, email: string, password = PASSWORD): Promise<Session> {
  await register(name, email, password);
  await confirm(email);
  return login(email, password);
}

describe('POST /auth/register', () => {
  test('creates the account and emails the link, without opening a session', async () => {
    const response = await post('/auth/register', { name: 'Ada', email: 'ada@example.com', password: PASSWORD });

    expect(response.statusCode).toBe(201);
    expect(response.json<object>()).not.toHaveProperty('token_pair');
    expect(response.json<{ user: User }>().user).toMatchObject({
      id: 1,
      email: 'ada@example.com',
      email_verified: false,
    });
    expect(response.cookies).toHaveLength(0);
    expect(t.email.sent).toEqual([expect.objectContaining({ to: 'ada@example.com', templateName: 'confirmation' })]);
  });

  test('the email is trimmed and lower-cased; a second account with another case is a conflict', async () => {
    const user = await register('Ada', '  Ada@Example.COM ');
    expect(user.email).toBe('ada@example.com');

    const response = await post('/auth/register', { name: 'Other', email: 'ADA@example.com', password: PASSWORD });

    expect(response.statusCode).toBe(409);
    expect(response.json<unknown>()).toEqual({
      status: 409,
      error: 'Conflict',
      message: 'email ada@example.com already in use',
    });
  });

  test('an address list or header injection is not an email', async () => {
    for (const email of ['a@example.com, b@example.com', 'a@example.com\r\nBcc: b@example.com', 'a b@example.com']) {
      const response = await post('/auth/register', { name: 'X', email, password: PASSWORD });
      expect(response.statusCode).toBe(422);
    }
    expect(t.email.sent).toHaveLength(0);
  });

  test('missing fields and a short password are bad requests', async () => {
    const missing = await post('/auth/register', {});
    expect(missing.statusCode).toBe(400);
    expect(missing.json<unknown>()).toMatchObject({ message: 'Name, email and password are required' });

    const short = await post('/auth/register', { name: 'Short', email: 'short@example.com', password: '1234567' });
    expect(short.statusCode).toBe(400);
    expect(short.json<unknown>()).toMatchObject({ message: 'Password must be at least 8 characters' });
  });
});

describe('POST /auth/login', () => {
  test('returns a session and stores the last access', async () => {
    const session = await signUp('Ada', 'ada@example.com');
    const me = await t.app.inject({
      method: 'GET',
      url: '/api/users/me',
      headers: bearer(session.token_pair.access_token),
    });

    expect(session.user.id).toBe(1);
    expect(me.statusCode).toBe(200);
    expect(me.json<User>().last_access).toEqual(expect.any(String));
  });

  test('an unconfirmed account is refused with its own error, after the password check', async () => {
    await register('Ada', 'ada@example.com');

    const unverified = await post('/auth/login', { email: 'ada@example.com', password: PASSWORD });
    expect(unverified.statusCode).toBe(403);
    expect(unverified.json<unknown>()).toEqual({ status: 403, error: 'Forbidden', message: 'email not verified' });

    const wrong = await post('/auth/login', { email: 'ada@example.com', password: 'wrongpassword' });
    expect(wrong.statusCode).toBe(401);
  });

  test('wrong password and unknown user get the same 401', async () => {
    await signUp('Ada', 'ada@example.com');

    for (const payload of [
      { email: 'ada@example.com', password: 'wrongpassword' },
      { email: 'nobody@example.com', password: PASSWORD },
    ]) {
      const response = await post('/auth/login', payload);
      expect(response.statusCode).toBe(401);
      expect(response.json<unknown>()).toEqual({ status: 401, error: 'Unauthorized', message: 'invalid credentials' });
    }
  });

  test('the email is matched whatever its case', async () => {
    await signUp('Ada', 'ada@example.com');

    expect((await post('/auth/login', { email: 'ADA@Example.com', password: PASSWORD })).statusCode).toBe(200);
  });

  test('empty credentials are a bad request', async () => {
    const response = await post('/auth/login', { email: '', password: '' });
    expect(response.statusCode).toBe(400);
    expect(response.json<unknown>()).toMatchObject({ error: 'Bad Request' });
  });

  test('a form-encoded body is refused (only the email link pages accept forms)', async () => {
    const response = await t.app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: FORM,
      payload: 'email=ada%40example.com&password=password123',
    });
    expect([400, 415]).toContain(response.statusCode);
  });
});

describe('POST /auth/refresh', () => {
  test('rotates the pair; the old refresh token cannot be used again', async () => {
    const { token_pair: first } = await signUp('Ada', 'ada@example.com');

    const rotated = await post('/auth/refresh', { refresh_token: first.refresh_token });
    expect(rotated.statusCode).toBe(200);
    const { token_pair: second } = rotated.json<Pick<Session, 'token_pair'>>();
    expect(second.refresh_token).not.toBe(first.refresh_token);

    const reused = await post('/auth/refresh', { refresh_token: first.refresh_token });
    expect(reused.statusCode).toBe(401);
  });

  test('a replayed token revokes the whole family (theft detection)', async () => {
    const { token_pair: stolen } = await signUp('Ada', 'ada@example.com');
    const legit = (await post('/auth/refresh', { refresh_token: stolen.refresh_token })).json<
      Pick<Session, 'token_pair'>
    >();

    const replay = await post('/auth/refresh', { refresh_token: stolen.refresh_token });
    expect(replay.statusCode).toBe(401);
    expect(replay.json<unknown>()).toMatchObject({ message: 'token reuse detected' });

    const afterTheft = await post('/auth/refresh', { refresh_token: legit.token_pair.refresh_token });
    expect(afterTheft.statusCode).toBe(401);
    expect(afterTheft.json<unknown>()).toMatchObject({ message: 'refresh token has been revoked' });
  });

  test('a disabled account cannot refresh', async () => {
    const { token_pair } = await signUp('Ada', 'ada@example.com');
    await db.dataSource.query("UPDATE users SET active = false WHERE email = 'ada@example.com'");

    const response = await post('/auth/refresh', { refresh_token: token_pair.refresh_token });
    expect(response.statusCode).toBe(401);
    expect(response.json<unknown>()).toMatchObject({ message: 'account disabled' });

    const me = await t.app.inject({ method: 'GET', url: '/api/users/me', headers: bearer(token_pair.access_token) });
    expect(me.statusCode).toBe(401);
  });

  test('garbage and missing tokens are rejected', async () => {
    expect((await post('/auth/refresh', { refresh_token: 'not-a-jwt' })).statusCode).toBe(401);
    expect((await post('/auth/refresh', {})).statusCode).toBe(400);
  });
});

describe('POST /auth/logout', () => {
  test('logs out and blacklists the access token', async () => {
    const { token_pair } = await signUp('Ada', 'ada@example.com');

    const logout = await post('/auth/logout', undefined, bearer(token_pair.access_token));
    expect(logout.statusCode).toBe(200);
    expect(logout.json<unknown>()).toEqual({ message: 'logged out successfully' });

    const again = await post('/auth/logout', undefined, bearer(token_pair.access_token));
    expect(again.statusCode).toBe(401);
    expect(again.json<unknown>()).toMatchObject({ message: 'token has been revoked' });

    expect((await post('/auth/refresh', { refresh_token: token_pair.refresh_token })).statusCode).toBe(401);
  });

  test('protected routes without a token are 401', async () => {
    const response = await post('/auth/logout');
    expect(response.statusCode).toBe(401);
    expect(response.json<unknown>()).toMatchObject({ message: 'missing authentication token' });
  });
});

describe('cookie mode (X-Auth-Mode: cookie)', () => {
  test('tokens go in httpOnly cookies, not in the body, and refresh reads the cookie', async () => {
    await register('Ada', 'ada@example.com');
    await confirm('ada@example.com');

    const response = await post(
      '/auth/login',
      { email: 'ada@example.com', password: PASSWORD },
      { 'x-auth-mode': 'cookie' },
    );

    expect(response.statusCode).toBe(200);
    expect(response.json<object>()).not.toHaveProperty('token_pair');
    const access = response.cookies.find(cookie => cookie.name === 'access_token');
    const refresh = response.cookies.find(cookie => cookie.name === 'refresh_token');
    expect(access).toMatchObject({ httpOnly: true, path: '/', sameSite: 'Lax', secure: true });
    expect(refresh).toMatchObject({ httpOnly: true, path: '/auth/refresh' });

    // The access cookie authenticates requests too.
    const me = await t.app.inject({
      method: 'GET',
      url: '/api/users/me',
      cookies: { access_token: access?.value ?? '' },
    });
    expect(me.statusCode).toBe(200);

    // Without the header: a token read from the cookie is still answered with cookies only.
    const rotated = await t.app.inject({
      method: 'POST',
      url: '/auth/refresh',
      cookies: { refresh_token: refresh?.value ?? '' },
    });
    expect(rotated.statusCode).toBe(200);
    expect(rotated.json<unknown>()).toEqual({ message: 'tokens refreshed' });
    expect(rotated.body).not.toContain('refresh_token');
    expect(rotated.cookies.map(cookie => cookie.name).sort()).toEqual(['access_token', 'refresh_token']);
  });
});

describe('email confirmation', () => {
  test('opening the link shows a form and changes nothing; posting it confirms once', async () => {
    await register('Ada', 'ada@example.com');
    const token = tokenFromEmail('ada@example.com', 'confirmUrl');

    const page = await t.app.inject({ method: 'GET', url: `/auth/confirm-email?token=${token}` });
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
    expect(page.headers['cache-control']).toBe('no-store');
    expect(page.body).toContain('action="/auth/confirm-email"');
    expect(page.body).toContain(`value="${token}"`);
    expect(page.body).not.toContain('<script');
    expect((await post('/auth/login', { email: 'ada@example.com', password: PASSWORD })).statusCode).toBe(403);

    const submitted = await t.app.inject({
      method: 'POST',
      url: '/auth/confirm-email',
      headers: FORM,
      payload: `token=${token}`,
    });
    expect(submitted.statusCode).toBe(200);
    expect(submitted.headers['content-type']).toContain('text/html');
    expect(submitted.body).toContain('Email confirmed');

    const { token_pair } = await login('ada@example.com');
    const me = await t.app.inject({ method: 'GET', url: '/api/users/me', headers: bearer(token_pair.access_token) });
    expect(me.json<User>().email_verified).toBe(true);

    const reused = await post('/auth/confirm-email', { token });
    expect(reused.statusCode).toBe(409);
    expect(reused.json<unknown>()).toMatchObject({ message: 'Token already used' });
  });

  test('a malformed link token gets an error page, escaped', async () => {
    const page = await t.app.inject({ method: 'GET', url: '/auth/confirm-email?token=%22%3E%3Cscript%3E' });

    expect(page.statusCode).toBe(400);
    expect(page.body).not.toContain('<script>');
  });

  test('the database stores the digest of the token, never the token', async () => {
    await register('Ada', 'ada@example.com');
    const token = tokenFromEmail('ada@example.com', 'confirmUrl');

    const rows = await db.dataSource.query<Array<{ token_hash: string }>>(
      'SELECT token_hash FROM email_verification_tokens',
    );
    expect(rows).toEqual([{ token_hash: createHash('sha256').update(token).digest('hex') }]);
  });

  test('unknown tokens are 404 and a missing token is 400', async () => {
    expect((await post('/auth/confirm-email', { token: 'f'.repeat(64) })).statusCode).toBe(404);
    expect((await post('/auth/confirm-email', {})).statusCode).toBe(400);
  });

  test('resend verification answers the same whatever the account state', async () => {
    await register('Ada', 'ada@example.com');

    const known = await post('/auth/resend-verification', { email: 'ada@example.com' });
    const unknown = await post('/auth/resend-verification', { email: 'nobody@example.com' });
    await t.background.idle();

    expect(known.statusCode).toBe(200);
    expect(unknown.json<unknown>()).toEqual(known.json<unknown>());
    expect(t.email.sent.map(message => message.to)).toEqual(['ada@example.com', 'ada@example.com']);
  });
});

describe('password reset', () => {
  test('forgot + reset sets a new password with a single-use token and ends every session', async () => {
    const { token_pair: oldSession } = await signUp('Ada', 'ada@example.com');

    const forgot = await post('/auth/forgot-password', { email: 'ada@example.com' });
    expect(forgot.statusCode).toBe(200);
    await t.background.idle();
    expect(t.email.sent.at(-1)).toMatchObject({ to: 'ada@example.com', templateName: 'reset_password' });
    const token = tokenFromEmail('ada@example.com', 'resetUrl');

    const reset = await post('/auth/reset-password', { token, new_password: 'brand-new-secret' });
    expect(reset.statusCode).toBe(200);
    expect(reset.json<unknown>()).toEqual({ message: 'password reset' });

    expect((await post('/auth/login', { email: 'ada@example.com', password: PASSWORD })).statusCode).toBe(401);
    await login('ada@example.com', 'brand-new-secret');
    expect((await post('/auth/refresh', { refresh_token: oldSession.refresh_token })).statusCode).toBe(401);

    const reused = await post('/auth/reset-password', { token, new_password: 'another-secret' });
    expect(reused.statusCode).toBe(409);
  });

  test('the emailed link opens a form that posts the new password', async () => {
    await signUp('Ada', 'ada@example.com');
    await post('/auth/forgot-password', { email: 'ada@example.com' });
    await t.background.idle();
    const token = tokenFromEmail('ada@example.com', 'resetUrl');

    const page = await t.app.inject({ method: 'GET', url: `/auth/reset-password?token=${token}` });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('action="/auth/reset-password"');
    expect(page.body).toContain('name="new_password"');

    const submitted = await t.app.inject({
      method: 'POST',
      url: '/auth/reset-password',
      headers: FORM,
      payload: `token=${token}&new_password=brand-new-secret`,
    });
    expect(submitted.statusCode).toBe(200);
    expect(submitted.body).toContain('Password changed');
    await login('ada@example.com', 'brand-new-secret');

    const again = await t.app.inject({
      method: 'POST',
      url: '/auth/reset-password',
      headers: FORM,
      payload: `token=${token}&new_password=another-secret`,
    });
    expect(again.statusCode).toBe(409);
    expect(again.headers['content-type']).toContain('text/html');
  });

  test('unknown emails get the same answer and no email', async () => {
    await signUp('Ada', 'ada@example.com');
    const known = await post('/auth/forgot-password', { email: 'ada@example.com' });
    const unknown = await post('/auth/forgot-password', { email: 'nobody@example.com' });
    await t.background.idle();

    expect(unknown.statusCode).toBe(200);
    expect(unknown.json<unknown>()).toEqual({ message: 'if the email exists, a reset link has been sent' });
    expect(known.json<unknown>()).toEqual(unknown.json<unknown>());
    expect(t.email.sent.filter(message => message.templateName === 'reset_password')).toHaveLength(1);
  });
});

describe('PUT /auth/change-password', () => {
  test('changes the password after checking the current one, and ends the other sessions', async () => {
    const { token_pair } = await signUp('Ada', 'ada@example.com');
    const change = (current: string, next: string) =>
      t.app.inject({
        method: 'PUT',
        url: '/auth/change-password',
        headers: bearer(token_pair.access_token),
        payload: { current_password: current, new_password: next },
      });

    const wrong = await change('wrong-current', 'new-secret-1');
    expect(wrong.statusCode).toBe(401);
    expect(wrong.json<unknown>()).toMatchObject({ message: 'Current password is incorrect' });

    const ok = await change(PASSWORD, 'new-secret-1');
    expect(ok.statusCode).toBe(200);
    expect(ok.json<unknown>()).toEqual({ message: 'password changed' });
    await login('ada@example.com', 'new-secret-1');
    expect((await post('/auth/refresh', { refresh_token: token_pair.refresh_token })).statusCode).toBe(401);
  });
});

describe('security blocks', () => {
  test('three refresh token replays block the account without telling why; an admin lifts the block', async () => {
    await signUp('Replay', 'replay@example.com');

    for (let round = 0; round < 3; round++) {
      const { token_pair } = await login('replay@example.com');
      expect((await post('/auth/refresh', { refresh_token: token_pair.refresh_token })).statusCode).toBe(200);
      expect((await post('/auth/refresh', { refresh_token: token_pair.refresh_token })).statusCode).toBe(401);
    }

    const blocked = await post('/auth/login', { email: 'replay@example.com', password: PASSWORD });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json<unknown>()).toEqual({ status: 403, error: 'Forbidden', message: 'account blocked' });

    await signUp('Admin', 'admin@example.com');
    await db.dataSource.query("UPDATE users SET admin = true WHERE email = 'admin@example.com'");
    const admin = await login('admin@example.com');
    const regular = await signUp('Regular', 'regular@example.com');

    const forbidden = await post('/api/security/users/1/unblock', undefined, bearer(regular.token_pair.access_token));
    expect(forbidden.statusCode).toBe(403);

    const unblock = await post('/api/security/users/1/unblock', undefined, bearer(admin.token_pair.access_token));
    expect(unblock.statusCode).toBe(200);
    expect(unblock.json<unknown>()).toEqual({ message: 'user unblocked' });

    await login('replay@example.com');

    // Demoted in the database: the admin token stops working for admin routes at once.
    await db.dataSource.query("UPDATE users SET admin = false WHERE email = 'admin@example.com'");
    const demoted = await post('/api/security/users/1/unblock', undefined, bearer(admin.token_pair.access_token));
    expect(demoted.statusCode).toBe(403);
  });
});

describe('rate limits', () => {
  test('credential routes have a strict per-IP limit', async () => {
    t = makeTestApp({
      dataSource: db.dataSource,
      http: {
        rateLimit: {
          global: { max: 1000, windowMs: 60_000 },
          auth: { max: 3, windowMs: 60_000 },
          account: { max: 1000, windowMs: 60_000 },
        },
      },
    });

    const statuses: number[] = [];
    for (let attempt = 0; attempt < 4; attempt++) {
      statuses.push((await post('/auth/login', { email: `u${attempt}@example.com`, password: PASSWORD })).statusCode);
    }

    expect(statuses).toEqual([401, 401, 401, 429]);
  });

  test('one account has its own limit, whatever IP the attempts come from', async () => {
    t = makeTestApp({
      dataSource: db.dataSource,
      http: {
        rateLimit: {
          global: { max: 1000, windowMs: 60_000 },
          auth: { max: 1000, windowMs: 60_000 },
          account: { max: 2, windowMs: 60_000 },
        },
      },
    });
    const attempt = (ip: string, email = 'ada@example.com') =>
      t.app.inject({ method: 'POST', url: '/auth/login', remoteAddress: ip, payload: { email, password: 'guess' } });

    expect((await attempt('10.0.0.1')).statusCode).toBe(401);
    expect((await attempt('10.0.0.2')).statusCode).toBe(401);
    const blocked = await attempt('10.0.0.3');
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
    expect((await attempt('10.0.0.4', 'other@example.com')).statusCode).toBe(401);
  });

  test('when the counters cannot be read, requests are refused (fail closed), probes are not', async () => {
    t = makeTestApp({
      dataSource: db.dataSource,
      register: child => child.register(SHARED_DEPENDENCIES.CacheProvider, { useValue: fakeCache(false) }),
    });

    expect((await post('/auth/login', { email: 'ada@example.com', password: PASSWORD })).statusCode).toBe(500);
    expect((await t.app.inject({ method: 'GET', url: '/health' })).statusCode).toBe(200);
  });
});
