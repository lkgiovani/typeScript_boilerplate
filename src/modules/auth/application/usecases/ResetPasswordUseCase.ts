import type { ResetPasswordInput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { AuthErrors } from '@modules/auth/domain/errors';
import type { PasswordResetToken } from '@modules/auth/domain/models/VerificationTokens';
import type { VerificationTokenRepository } from '@modules/auth/domain/repositories/VerificationTokenRepository';
import type { Accounts } from '@modules/users/contract/Accounts';
import type { UseCase } from '@shared/application/UseCase';
import { isNotFound } from '@shared/domain/exceptions/guards';
import type { TxManager } from '@shared/domain/providers/TxManager/TxManager';

/** Spends a password reset token and sets the new password, atomically: a rejected password keeps the token usable. */
class ResetPasswordUseCase implements UseCase<ResetPasswordInput, void> {
  constructor(
    private readonly verifications: VerificationTokenRepository,
    private readonly accounts: Accounts,
    private readonly tx: TxManager,
  ) {}

  async execute(input: ResetPasswordInput): Promise<void> {
    if (!input.token || !input.newPassword) throw AuthErrors.missingResetFields();

    await this.tx.withinTx(async () => {
      const token = await this.lock(input.token);
      token.consume(new Date());
      await this.verifications.savePasswordResetToken(token);
      await this.accounts.resetPassword(token.userId, input.newPassword);
    });
  }

  private async lock(raw: string): Promise<PasswordResetToken> {
    try {
      return await this.verifications.lockPasswordResetToken(raw);
    } catch (error) {
      if (isNotFound(error)) throw AuthErrors.invalidOrExpiredVerificationToken();
      throw error;
    }
  }
}

export { ResetPasswordUseCase };
