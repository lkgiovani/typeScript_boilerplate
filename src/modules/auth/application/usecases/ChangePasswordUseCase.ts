import type { ChangePasswordInput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { AuthErrors } from '@modules/auth/domain/errors';
import type { Accounts } from '@modules/users/contract/Accounts';
import type { UseCase } from '@shared/application/UseCase';

/** Replaces the password of the authenticated user. */
class ChangePasswordUseCase implements UseCase<ChangePasswordInput, void> {
  constructor(private readonly accounts: Accounts) {}

  async execute(input: ChangePasswordInput): Promise<void> {
    if (!input.currentPassword || !input.newPassword) throw AuthErrors.missingPasswordFields();
    await this.accounts.changePassword(input.userId, input.currentPassword, input.newPassword);
  }
}

export { ChangePasswordUseCase };
