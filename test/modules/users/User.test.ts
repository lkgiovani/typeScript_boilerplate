import { describe, expect, test } from 'bun:test';
import { User, validatePassword } from '@modules/users/domain/models/User';
import { ExceptionCode } from '@shared/domain/enums/ExceptionCode';

describe('User', () => {
  test('create starts an active, unverified local account without credentials', () => {
    const user = User.create('Ada', 'ada@example.com');
    const state = user.snapshot();

    expect(state).toMatchObject({ id: 0, name: 'Ada', active: true, emailVerified: false, source: 'LOCAL' });
    expect(user.passwordHash).toBeNull();
  });

  test('create requires name and email', () => {
    expect(() => User.create('', 'ada@example.com')).toThrow('Name and email are required');
    expect(() => User.create('Ada', '')).toThrow('Name and email are required');
  });

  test('updateProfile changes only the given fields', () => {
    const user = User.createLocal('Ada', 'ada@example.com', 'hash');

    user.updateProfile({ imgUrl: 'https://img' });

    expect(user.snapshot()).toMatchObject({ name: 'Ada', imgUrl: 'https://img' });
  });

  test('updateProfile rejects an empty change set and an empty name without modifying anything', () => {
    const user = User.create('Ada', 'ada@example.com');

    expect(() => user.updateProfile({})).toThrow('No fields to update');
    expect(() => user.updateProfile({ name: '', imgUrl: 'https://img' })).toThrow('Name cannot be empty');
    expect(user.snapshot()).toMatchObject({ name: 'Ada', imgUrl: null });
  });

  test('disabled accounts cannot sign in', () => {
    const user = User.restore({ ...User.create('Ada', 'ada@example.com').snapshot(), active: false });

    expect(() => user.ensureCanSignIn()).toThrow(expect.objectContaining({ code: ExceptionCode.Unauthenticated }));
  });

  test('credentials, email verification and last access', () => {
    const user = User.create('Ada', 'ada@example.com');
    const at = new Date('2026-01-01T00:00:00Z');

    user.setPasswordHash('hash');
    user.verifyEmail();
    user.recordAccess(at);

    expect(user.passwordHash).toBe('hash');
    expect(user.snapshot()).toMatchObject({ emailVerified: true, lastAccess: at });
  });

  test('validatePassword enforces the minimum length', () => {
    expect(() => validatePassword('1234567')).toThrow(expect.objectContaining({ code: ExceptionCode.InvalidArgument }));
    expect(() => validatePassword('12345678')).not.toThrow();
  });
});
