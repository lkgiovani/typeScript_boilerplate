import { UsersErrors } from '@modules/users/domain/errors';
import type { UserRepository } from '@modules/users/domain/repositories/UserRepository';
import { isNotFound } from '@shared/domain/exceptions/guards';

/** The single place that enforces "one account per email" before insertion (the unique index is the last line of defense). */
async function ensureEmailAvailable(users: UserRepository, email: string): Promise<void> {
  try {
    await users.getByEmail(email);
  } catch (error) {
    if (isNotFound(error)) return;
    throw error;
  }
  throw UsersErrors.emailTaken(email);
}

export { ensureEmailAvailable };
