import type { ChangePasswordInput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { AuthErrors } from '@modules/auth/domain/errors';
import type { RefreshTokenRepository } from '@modules/auth/domain/repositories/RefreshTokenRepository';
import type { VerificationTokenRepository } from '@modules/auth/domain/repositories/VerificationTokenRepository';
import type { Accounts } from '@modules/users/contract/Accounts';
import type { UseCase } from '@shared/application/UseCase';
import type { TxManager } from '@shared/domain/providers/TxManager/TxManager';

/**
 * Replaces the password of the authenticated user and ends every session opened with the old one:
 * whoever knew it (the reason passwords are changed) cannot keep renewing tokens.
 */
class ChangePasswordUseCase implements UseCase<ChangePasswordInput, void> {
  constructor(
    private readonly accounts: Accounts,
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly verifications: VerificationTokenRepository,
    private readonly tx: TxManager,
  ) {}

  async execute(input: ChangePasswordInput): Promise<void> {
    if (!input.currentPassword || !input.newPassword) throw AuthErrors.missingPasswordFields();

    await this.tx.withinTx(async () => {
      await this.accounts.changePassword(input.userId, input.currentPassword, input.newPassword);

      const now = new Date();
      await this.refreshTokens.revokeAllForUser(input.userId, now);
      await this.verifications.invalidatePasswordResetTokens(input.userId, now);
    });
  }
}

export { ChangePasswordUseCase };
