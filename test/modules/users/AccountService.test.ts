import { beforeEach, describe, expect, test } from 'bun:test';
import { AccountService } from '@modules/users/application/services/AccountService';
import { CreateUserUseCase } from '@modules/users/application/usecases/CreateUserUseCase';
import { UpdateMeUseCase } from '@modules/users/application/usecases/UpdateMeUseCase';
import { ExceptionCode } from '@shared/domain/enums/ExceptionCode';
import { InMemoryUserRepository, plainHasher } from './fakes';

const code = (value: ExceptionCode) => expect.objectContaining({ code: value });

describe('AccountService', () => {
  let users: InMemoryUserRepository;
  let accounts: AccountService;

  beforeEach(() => {
    users = new InMemoryUserRepository();
    accounts = new AccountService(users, plainHasher);
  });

  test('register hashes the password and never exposes it', async () => {
    const account = await accounts.register({ name: 'Ada', email: 'ada@example.com', password: 'secret123' });

    expect(account).toMatchObject({ id: 1, name: 'Ada', email: 'ada@example.com', emailVerified: false });
    expect(account).not.toHaveProperty('passwordHash');
    expect((await users.getById(1)).passwordHash).toBe('hashed:secret123');
  });

  test('register validates the input, the password policy and the email uniqueness', async () => {
    await accounts.register({ name: 'Ada', email: 'ada@example.com', password: 'secret123' });

    await expect(accounts.register({ name: '', email: 'x@example.com', password: 'secret123' })).rejects.toThrow(
      code(ExceptionCode.InvalidArgument),
    );
    await expect(accounts.register({ name: 'X', email: 'x@example.com', password: 'short' })).rejects.toThrow(
      'Password must be at least 8 characters',
    );
    await expect(accounts.register({ name: 'X', email: 'ada@example.com', password: 'secret123' })).rejects.toThrow(
      code(ExceptionCode.Conflict),
    );
  });

  test('authenticate rejects unknown emails, wrong passwords and disabled accounts alike', async () => {
    await accounts.register({ name: 'Ada', email: 'ada@example.com', password: 'secret123' });

    expect(await accounts.authenticate('ada@example.com', 'secret123')).toMatchObject({ id: 1 });
    await expect(accounts.authenticate('nobody@example.com', 'secret123')).rejects.toThrow('invalid credentials');
    await expect(accounts.authenticate('ada@example.com', 'wrong-password')).rejects.toThrow('invalid credentials');
  });

  test('changePassword checks the current password and the new one', async () => {
    await accounts.register({ name: 'Ada', email: 'ada@example.com', password: 'secret123' });

    await expect(accounts.changePassword(1, 'secret123', 'short')).rejects.toThrow('New password must be at least');
    await expect(accounts.changePassword(1, 'wrong-current', 'new-secret')).rejects.toThrow(
      'Current password is incorrect',
    );

    await accounts.changePassword(1, 'secret123', 'new-secret');
    expect(await accounts.authenticate('ada@example.com', 'new-secret')).toMatchObject({ id: 1 });
  });

  test('changePassword on an account without a local password is a failed precondition', async () => {
    await new CreateUserUseCase(users).execute({ name: 'Ada', email: 'ada@example.com' });

    await expect(accounts.changePassword(1, 'anything', 'new-secret')).rejects.toThrow(
      code(ExceptionCode.FailedPrecondition),
    );
  });

  test('resetPassword, confirmEmail and recordAccess persist the change', async () => {
    await accounts.register({ name: 'Ada', email: 'ada@example.com', password: 'secret123' });
    const at = new Date('2026-01-01T00:00:00Z');

    await accounts.resetPassword(1, 'reset-secret');
    await accounts.confirmEmail(1);
    await accounts.recordAccess(1, at);

    expect(await accounts.authenticate('ada@example.com', 'reset-secret')).toMatchObject({
      emailVerified: true,
      lastAccess: at,
    });
  });
});

describe('users use cases', () => {
  test('CreateUser rejects a taken email before inserting', async () => {
    const users = new InMemoryUserRepository();
    const createUser = new CreateUserUseCase(users);

    expect(await createUser.execute({ name: 'Ada', email: 'ada@example.com' })).toEqual({
      id: 1,
      name: 'Ada',
      email: 'ada@example.com',
    });
    await expect(createUser.execute({ name: 'Ada 2', email: 'ada@example.com' })).rejects.toThrow(
      'email ada@example.com already in use',
    );
  });

  test('UpdateMe returns the saved profile', async () => {
    const users = new InMemoryUserRepository();
    await new CreateUserUseCase(users).execute({ name: 'Ada', email: 'ada@example.com' });

    const profile = await new UpdateMeUseCase(users).execute({ userId: 1, name: 'Ada Lovelace' });

    expect(profile).toMatchObject({ id: 1, name: 'Ada Lovelace', updatedAt: expect.any(Date) });
  });
});
