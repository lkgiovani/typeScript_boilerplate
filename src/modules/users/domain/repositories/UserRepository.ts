import type { User } from '../models/User';

/** Stores users. Lookups throw NOT_FOUND (`UsersErrors.userNotFound`) when the user does not exist, never return null. */
interface UserRepository {
  /** Returns the user as persisted (id filled). CONFLICT when the email is taken. */
  add(user: User): Promise<User>;
  /** Returns the user as persisted (updatedAt filled). */
  save(user: User): Promise<User>;
  getById(id: number): Promise<User>;
  getByEmail(email: string): Promise<User>;
}

export type { UserRepository };
