import { UsersErrors } from '@modules/users/domain/errors';
import { User } from '@modules/users/domain/models/User';
import type { PasswordHasher } from '@modules/users/domain/providers/PasswordHasher';
import type { UserRepository } from '@modules/users/domain/repositories/UserRepository';

/** In-memory UserRepository with the same contract as the TypeORM one (NOT_FOUND, CONFLICT on email). */
class InMemoryUserRepository implements UserRepository {
  private readonly rows = new Map<number, User>();
  private nextId = 1;

  async add(user: User): Promise<User> {
    const snapshot = user.snapshot();
    if ([...this.rows.values()].some(existing => existing.email === snapshot.email)) {
      throw UsersErrors.emailTaken(snapshot.email);
    }
    const stored = User.restore({ ...snapshot, id: this.nextId++ });
    this.rows.set(stored.id, stored);
    return User.restore(stored.snapshot());
  }

  async save(user: User): Promise<User> {
    if (!this.rows.has(user.id)) throw UsersErrors.userNotFound();
    const stored = User.restore({ ...user.snapshot(), updatedAt: new Date() });
    this.rows.set(stored.id, stored);
    return User.restore(stored.snapshot());
  }

  async getById(id: number): Promise<User> {
    const user = this.rows.get(id);
    if (!user) throw UsersErrors.userNotFound();
    return User.restore(user.snapshot());
  }

  async getByEmail(email: string): Promise<User> {
    const user = [...this.rows.values()].find(candidate => candidate.email.toLowerCase() === email.toLowerCase());
    if (!user) throw UsersErrors.userNotFound();
    return User.restore(user.snapshot());
  }
}

/** Reversible "hash" so tests can assert on what was stored. */
const plainHasher: PasswordHasher = {
  hash: async plain => `hashed:${plain}`,
  matches: async (hash, plain) => hash === `hashed:${plain}`,
};

export { InMemoryUserRepository, plainHasher };
