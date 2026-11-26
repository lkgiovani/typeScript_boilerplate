import { toAccount } from '@modules/users/application/mappers/accountMapper';
import type { Account, Accounts, RegisterAccountInput } from '@modules/users/contract/Accounts';
import { MIN_PASSWORD_LENGTH, UsersErrors } from '@modules/users/domain/errors';
import { User, validatePassword } from '@modules/users/domain/models/User';
import type { PasswordHasher } from '@modules/users/domain/providers/PasswordHasher';
import type { UserRepository } from '@modules/users/domain/repositories/UserRepository';
import { isNotFound } from '@shared/domain/exceptions/guards';
import { ensureEmailAvailable } from './ensureEmailAvailable';

/** Application service behind the `Accounts` contract: the only way other modules reach user data and credentials. */
class AccountService implements Accounts {
  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
  ) {}

  async register(input: RegisterAccountInput): Promise<Account> {
    if (!input.name || !input.email || !input.password) throw UsersErrors.missingRegistrationFields();
    validatePassword(input.password);
    await ensureEmailAvailable(this.users, input.email);

    const user = User.createLocal(input.name, input.email, await this.hashPassword(input.password));
    return toAccount(await this.users.add(user));
  }

  async authenticate(email: string, password: string): Promise<Account> {
    let user: User;
    try {
      user = await this.users.getByEmail(email);
    } catch (error) {
      if (isNotFound(error)) throw UsersErrors.invalidCredentials();
      throw error;
    }

    user.ensureCanSignIn();

    const hash = user.passwordHash;
    if (hash === null || !(await this.hasher.matches(hash, password))) throw UsersErrors.invalidCredentials();

    return toAccount(user);
  }

  async get(id: number): Promise<Account> {
    return toAccount(await this.users.getById(id));
  }

  async getByEmail(email: string): Promise<Account> {
    return toAccount(await this.users.getByEmail(email));
  }

  confirmEmail(id: number): Promise<void> {
    return this.change(id, async user => user.verifyEmail());
  }

  async changePassword(id: number, current: string, next: string): Promise<void> {
    if (next.length < MIN_PASSWORD_LENGTH) throw UsersErrors.newPasswordTooShort();

    await this.change(id, async user => {
      const hash = user.passwordHash;
      if (hash === null) throw UsersErrors.noLocalPassword();
      if (!(await this.hasher.matches(hash, current))) throw UsersErrors.currentPasswordIncorrect();
      user.setPasswordHash(await this.hashPassword(next));
    });
  }

  async resetPassword(id: number, next: string): Promise<void> {
    validatePassword(next);
    await this.change(id, async user => user.setPasswordHash(await this.hashPassword(next)));
  }

  recordAccess(id: number, at: Date): Promise<void> {
    return this.change(id, async user => user.recordAccess(at));
  }

  /** Loads a user, applies a behavior and saves the result. */
  private async change(id: number, apply: (user: User) => Promise<void>): Promise<void> {
    const user = await this.users.getById(id);
    await apply(user);
    await this.users.save(user);
  }

  private async hashPassword(plain: string): Promise<string> {
    try {
      return await this.hasher.hash(plain);
    } catch (error) {
      throw UsersErrors.failedToHashPassword(error);
    }
  }
}

export { AccountService };
