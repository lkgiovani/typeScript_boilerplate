import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { TypeORMUserRepository } from '@modules/users/infra/persistence/typeOrm/TypeORMUserRepository';
import { makeTestApp, startDatabase } from '../../support/app';
import type { TestDatabase } from '../../support/database';

// Real Postgres (PGlite + /migrations) behind the real users module; auth is faked with `x-test-user`.

let db: TestDatabase;

beforeAll(async () => {
  db = await startDatabase();
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.reset();
});

const admin = { 'x-test-user': '999', 'x-test-admin': 'true' };

function app() {
  return makeTestApp({ dataSource: db.dataSource, fakeAuth: true }).app;
}

async function createUser(name: string, email: string) {
  return app().inject({ method: 'POST', url: '/api/users', headers: admin, payload: { name, email } });
}

describe('POST /api/users', () => {
  test('creates a user (admin)', async () => {
    const response = await createUser('Ada', 'ada@example.com');

    expect(response.statusCode).toBe(201);
    expect(response.json<unknown>()).toEqual({ id: 1, name: 'Ada', email: 'ada@example.com' });
  });

  test('duplicate email is a conflict', async () => {
    await createUser('Ada', 'ada@example.com');

    const response = await createUser('Ada 2', 'ada@example.com');

    expect(response.statusCode).toBe(409);
    expect(response.json<unknown>()).toEqual({
      status: 409,
      error: 'Conflict',
      message: 'email ada@example.com already in use',
    });
  });

  test('empty or missing fields are a bad request', async () => {
    const empty = await createUser('', '');
    expect(empty.statusCode).toBe(400);
    expect(empty.json<unknown>()).toMatchObject({ message: 'Name and email are required' });

    const missing = await app().inject({ method: 'POST', url: '/api/users', headers: admin, payload: {} });
    expect(missing.statusCode).toBe(400);
  });

  test('requires an authenticated administrator', async () => {
    const anonymous = await app().inject({ method: 'POST', url: '/api/users', payload: { name: 'A', email: 'a@x' } });
    expect(anonymous.statusCode).toBe(401);

    const user = await app().inject({
      method: 'POST',
      url: '/api/users',
      headers: { 'x-test-user': '1' },
      payload: { name: 'A', email: 'a@x' },
    });
    expect(user.statusCode).toBe(403);
    expect(user.json<unknown>()).toMatchObject({ message: 'admin access required' });
  });
});

describe('GET /api/users/:id', () => {
  test('returns the user summary', async () => {
    await createUser('Ada', 'ada@example.com');

    const response = await app().inject({ method: 'GET', url: '/api/users/1', headers: admin });

    expect(response.statusCode).toBe(200);
    expect(response.json<unknown>()).toEqual({ id: 1, name: 'Ada', email: 'ada@example.com' });
  });

  test('unknown id is 404, a non-numeric id is a validation error', async () => {
    const missing = await app().inject({ method: 'GET', url: '/api/users/42', headers: admin });
    expect(missing.statusCode).toBe(404);
    expect(missing.json<unknown>()).toMatchObject({ message: 'User not found' });

    const invalid = await app().inject({ method: 'GET', url: '/api/users/abc', headers: admin });
    expect(invalid.statusCode).toBe(422);
  });
});

describe('/api/users/me', () => {
  test('GET returns the full profile of the caller', async () => {
    await createUser('Ada', 'ada@example.com');

    const response = await app().inject({ method: 'GET', url: '/api/users/me', headers: { 'x-test-user': '1' } });

    expect(response.statusCode).toBe(200);
    expect(response.json<unknown>()).toMatchObject({
      id: 1,
      name: 'Ada',
      img_url: null,
      admin: false,
      active: true,
      email_verified: false,
      source: 'LOCAL',
      created_at: expect.any(String),
    });
  });

  test('GET without authentication is 401', async () => {
    const response = await app().inject({ method: 'GET', url: '/api/users/me' });
    expect(response.statusCode).toBe(401);
  });

  test('PUT updates the profile and stamps updated_at', async () => {
    await createUser('Ada', 'ada@example.com');

    const response = await app().inject({
      method: 'PUT',
      url: '/api/users/me',
      headers: { 'x-test-user': '1' },
      payload: { name: 'Ada Lovelace', img_url: 'https://img.example.com/ada.png' },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json<unknown>()).toMatchObject({
      name: 'Ada Lovelace',
      img_url: 'https://img.example.com/ada.png',
      updated_at: expect.any(String),
    });

    const empty = await app().inject({
      method: 'PUT',
      url: '/api/users/me',
      headers: { 'x-test-user': '1' },
      payload: {},
    });
    expect(empty.statusCode).toBe(400);
  });

  test('PUT refuses an image URL that is not https', async () => {
    await createUser('Ada', 'ada@example.com');

    for (const img_url of ['javascript:alert(1)', 'http://img.example.com/a.png']) {
      const response = await app().inject({
        method: 'PUT',
        url: '/api/users/me',
        headers: { 'x-test-user': '1' },
        payload: { img_url },
      });
      expect(response.statusCode).toBeGreaterThanOrEqual(400);
      expect(response.statusCode).toBeLessThan(500);
    }
  });

  test('two stale copies saved one after the other keep both changes (no lost update)', async () => {
    await createUser('Ada', 'ada@example.com');
    const users = new TypeORMUserRepository(db.dataSource);
    const profileEdit = await users.getById(1);
    const passwordReset = await users.getById(1);

    passwordReset.setPasswordHash('new-hash');
    await users.save(passwordReset);
    profileEdit.updateProfile({ name: 'Ada Lovelace' });
    await users.save(profileEdit);

    expect(
      await db.dataSource.query<Array<{ name: string; password: string }>>(
        'SELECT name, password FROM users WHERE id = 1',
      ),
    ).toEqual([{ name: 'Ada Lovelace', password: 'new-hash' }]);
  });
});
