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

describe('User input rules', () => {
  test('the email is stored trimmed and in lower case, and must be one mailbox', () => {
    expect(User.create('Ada', '  Ada@Example.COM ').email).toBe('ada@example.com');
    for (const email of [
      'a@example.com,b@example.com',
      'a@example.com\r\nBcc: b@example.com',
      'not-an-email',
      `${'a'.repeat(250)}@example.com`,
    ]) {
      expect(() => User.create('Ada', email)).toThrow(expect.objectContaining({ code: ExceptionCode.InvalidArgument }));
    }
  });

  test('the profile image must be an https URL without credentials; empty clears it', () => {
    const user = User.create('Ada', 'ada@example.com');

    for (const imgUrl of [
      'javascript:alert(1)',
      'http://img.example.com/a.png',
      'https://user:pw@img.example.com/a.png',
      `https://img.example.com/${'a'.repeat(500)}`,
    ]) {
      expect(() => user.updateProfile({ imgUrl })).toThrow(
        expect.objectContaining({ code: ExceptionCode.InvalidArgument }),
      );
    }

    user.updateProfile({ imgUrl: 'https://img.example.com/a.png' });
    user.updateProfile({ imgUrl: '' });
    expect(user.snapshot().imgUrl).toBeNull();
  });

  test('changes() lists only what changed since load, so concurrent saves do not overwrite each other', () => {
    const stored = User.createLocal('Ada', 'ada@example.com', 'old-hash').snapshot();
    const profileEdit = User.restore({ ...stored, id: 1 });
    const passwordReset = User.restore({ ...stored, id: 1 });

    profileEdit.updateProfile({ name: 'Ada Lovelace' });
    passwordReset.setPasswordHash('new-hash');

    expect(profileEdit.changes()).toEqual({ name: 'Ada Lovelace' });
    expect(passwordReset.changes()).toEqual({ passwordHash: 'new-hash' });
    expect(User.restore({ ...stored, id: 1 }).changes()).toEqual({});
  });
});
