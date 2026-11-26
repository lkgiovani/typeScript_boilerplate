import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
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

type Session = {
  user: { id: number; email: string; email_verified: boolean; last_access?: string };
  token_pair: { access_token: string; refresh_token: string; expires_in: number };
};

const PASSWORD = 'password123';

function post(url: string, payload?: object, headers: Record<string, string> = {}) {
  return t.app.inject({ method: 'POST', url, payload, headers });
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

async function register(name: string, email: string, password = PASSWORD): Promise<Session> {
  const response = await post('/auth/register', { name, email, password });
  expect(response.statusCode).toBe(201);
  return response.json<Session>();
}

async function login(email: string, password = PASSWORD): Promise<Session> {
  const response = await post('/auth/login', { email, password });
  expect(response.statusCode).toBe(200);
  return response.json<Session>();
}

/** The `token` query parameter of the link in the n-th email sent. */
function tokenFromEmail(index: number, key: 'confirmUrl' | 'resetUrl'): string {
  const link = t.email.sent[index]?.data[key];
  if (!link) throw new Error(`email ${index} has no ${key}`);
  return new URL(link).searchParams.get('token') ?? '';
}

describe('POST /auth/register', () => {
  test('creates the account and returns the user with a token pair', async () => {
    const session = await register('Ada', 'ada@example.com');

    expect(session.user).toMatchObject({ id: 1, email: 'ada@example.com', email_verified: false });
    expect(session.token_pair).toMatchObject({ expires_in: 15 * 60 });
    expect(session.token_pair.access_token).not.toBe(session.token_pair.refresh_token);
    expect(t.email.sent).toEqual([expect.objectContaining({ to: 'ada@example.com', templateName: 'confirmation' })]);
  });

  test('duplicate email is a conflict that names the email', async () => {
    await register('Ada', 'ada@example.com');

    const response = await post('/auth/register', { name: 'Other', email: 'ada@example.com', password: PASSWORD });

    expect(response.statusCode).toBe(409);
    expect(response.json<unknown>()).toEqual({
      status: 409,
      error: 'Conflict',
      message: 'email ada@example.com already in use',
    });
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
    await register('Ada', 'ada@example.com');

    const session = await login('ada@example.com');
    const me = await t.app.inject({
      method: 'GET',
      url: '/api/users/me',
      headers: bearer(session.token_pair.access_token),
    });

    expect(session.user.id).toBe(1);
    expect(me.statusCode).toBe(200);
    expect(me.json<Session['user']>().last_access).toEqual(expect.any(String));
  });

  test('wrong password and unknown user get the same 401', async () => {
    await register('Ada', 'ada@example.com');

    for (const payload of [
      { email: 'ada@example.com', password: 'wrongpassword' },
      { email: 'nobody@example.com', password: PASSWORD },
    ]) {
      const response = await post('/auth/login', payload);
      expect(response.statusCode).toBe(401);
      expect(response.json<unknown>()).toEqual({ status: 401, error: 'Unauthorized', message: 'invalid credentials' });
    }
  });

  test('empty credentials are a bad request', async () => {
    const response = await post('/auth/login', { email: '', password: '' });
    expect(response.statusCode).toBe(400);
    expect(response.json<unknown>()).toMatchObject({ error: 'Bad Request' });
  });
});

describe('POST /auth/refresh', () => {
  test('rotates the pair; the old refresh token cannot be used again', async () => {
    const { token_pair: first } = await register('Ada', 'ada@example.com');

    const rotated = await post('/auth/refresh', { refresh_token: first.refresh_token });
    expect(rotated.statusCode).toBe(200);
    const { token_pair: second } = rotated.json<Pick<Session, 'token_pair'>>();
    expect(second.refresh_token).not.toBe(first.refresh_token);

    const reused = await post('/auth/refresh', { refresh_token: first.refresh_token });
    expect(reused.statusCode).toBe(401);
  });

  test('a replayed token revokes the whole family (theft detection)', async () => {
    await register('Ada', 'ada@example.com');
    const { token_pair: stolen } = await login('ada@example.com');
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

  test('garbage and missing tokens are rejected', async () => {
    expect((await post('/auth/refresh', { refresh_token: 'not-a-jwt' })).statusCode).toBe(401);
    expect((await post('/auth/refresh', {})).statusCode).toBe(400);
  });
});

describe('POST /auth/logout', () => {
  test('logs out and blacklists the access token', async () => {
    const { token_pair } = await register('Ada', 'ada@example.com');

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

    const rotated = await t.app.inject({
      method: 'POST',
      url: '/auth/refresh',
      headers: { 'x-auth-mode': 'cookie' },
      cookies: { refresh_token: refresh?.value ?? '' },
    });
    expect(rotated.statusCode).toBe(200);
    expect(rotated.json<unknown>()).toEqual({ message: 'tokens refreshed' });
    expect(rotated.cookies.map(cookie => cookie.name).sort()).toEqual(['access_token', 'refresh_token']);
  });
});

describe('email confirmation', () => {
  test('the emailed link confirms the email once', async () => {
    const { token_pair } = await register('Ada', 'ada@example.com');
    const token = tokenFromEmail(0, 'confirmUrl');

    const confirm = await t.app.inject({ method: 'GET', url: `/auth/confirm-email?token=${token}` });
    expect(confirm.statusCode).toBe(200);
    expect(confirm.json<unknown>()).toEqual({ message: 'email confirmed' });

    const me = await t.app.inject({ method: 'GET', url: '/api/users/me', headers: bearer(token_pair.access_token) });
    expect(me.json<Session['user']>().email_verified).toBe(true);

    const reused = await post('/auth/confirm-email', { token });
    expect(reused.statusCode).toBe(409);
    expect(reused.json<unknown>()).toMatchObject({ message: 'Token already used' });
  });

  test('unknown tokens are 404 and a missing token is 400', async () => {
    expect((await post('/auth/confirm-email', { token: 'f'.repeat(64) })).statusCode).toBe(404);
    expect((await post('/auth/confirm-email', {})).statusCode).toBe(400);
  });
});

describe('password reset', () => {
  test('forgot + reset sets a new password with a single-use token', async () => {
    await register('Ada', 'ada@example.com');

    const forgot = await post('/auth/forgot-password', { email: 'ada@example.com' });
    expect(forgot.statusCode).toBe(200);
    expect(t.email.sent[1]).toMatchObject({ to: 'ada@example.com', templateName: 'reset_password' });
    const token = tokenFromEmail(1, 'resetUrl');

    const reset = await post('/auth/reset-password', { token, new_password: 'brand-new-secret' });
    expect(reset.statusCode).toBe(200);
    expect(reset.json<unknown>()).toEqual({ message: 'password reset' });

    expect((await post('/auth/login', { email: 'ada@example.com', password: PASSWORD })).statusCode).toBe(401);
    await login('ada@example.com', 'brand-new-secret');

    const reused = await post('/auth/reset-password', { token, new_password: 'another-secret' });
    expect(reused.statusCode).toBe(409);
  });

  test('unknown emails succeed silently', async () => {
    const response = await post('/auth/forgot-password', { email: 'nobody@example.com' });

    expect(response.statusCode).toBe(200);
    expect(response.json<unknown>()).toEqual({ message: 'if the email exists, a reset link has been sent' });
    expect(t.email.sent).toHaveLength(0);
  });
});

describe('PUT /auth/change-password', () => {
  test('changes the password after checking the current one', async () => {
    const { token_pair } = await register('Ada', 'ada@example.com');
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
  });
});

describe('security blocks', () => {
  test('three refresh token replays block the account; an admin lifts the block', async () => {
    await register('Replay', 'replay@example.com');

    for (let round = 0; round < 3; round++) {
      const { token_pair } = await login('replay@example.com');
      expect((await post('/auth/refresh', { refresh_token: token_pair.refresh_token })).statusCode).toBe(200);
      expect((await post('/auth/refresh', { refresh_token: token_pair.refresh_token })).statusCode).toBe(401);
    }

    const blocked = await post('/auth/login', { email: 'replay@example.com', password: PASSWORD });
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json<unknown>()).toMatchObject({
      error: 'Forbidden',
      message: 'account blocked: Auto-block: 3 CRITICAL activities in 1h0m0s',
    });

    await register('Admin', 'admin@example.com');
    await db.dataSource.query("UPDATE users SET admin = true WHERE email = 'admin@example.com'");
    const admin = await login('admin@example.com');
    const regular = await register('Regular', 'regular@example.com');

    const forbidden = await post('/api/security/users/1/unblock', undefined, bearer(regular.token_pair.access_token));
    expect(forbidden.statusCode).toBe(403);

    const unblock = await post('/api/security/users/1/unblock', undefined, bearer(admin.token_pair.access_token));
    expect(unblock.statusCode).toBe(200);
    expect(unblock.json<unknown>()).toEqual({ message: 'user unblocked' });

    await login('replay@example.com');

    const nothingToLift = await post('/api/security/users/1/unblock', undefined, bearer(admin.token_pair.access_token));
    expect(nothingToLift.statusCode).toBe(404);
  });
});
