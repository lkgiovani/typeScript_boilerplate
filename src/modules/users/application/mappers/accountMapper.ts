import type { UserOutput } from '@modules/users/application/usecases/DTOs/UserDTOs';
import type { Account } from '@modules/users/contract/Accounts';
import type { User } from '@modules/users/domain/models/User';

function toAccount(user: User): Account {
  const { passwordHash: _credentials, ...account } = user.snapshot();
  return account;
}

function toUserOutput(user: User): UserOutput {
  return { id: user.id, name: user.name, email: user.email };
}

export { toAccount, toUserOutput };
