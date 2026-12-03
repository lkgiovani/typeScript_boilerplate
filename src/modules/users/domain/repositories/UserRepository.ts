import type { User } from '../models/User';

/** Stores users. Lookups throw NOT_FOUND (`UsersErrors.userNotFound`) when the user does not exist, never return null. */
interface UserRepository {
  /** Returns the user as persisted (id filled). CONFLICT when the email is taken. */
  add(user: User): Promise<User>;
  /**
   * Writes only the fields that changed since the user was loaded (`User.changes`), so concurrent
   * changes to different fields are both kept. Returns the user as persisted (updatedAt filled).
   */
  save(user: User): Promise<User>;
  getById(id: number): Promise<User>;
  /** `email` in its canonical form (lower case). The match ignores the letter case of the stored address. */
  getByEmail(email: string): Promise<User>;
}

export type { UserRepository };
