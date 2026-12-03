import type { ResetPasswordInput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { AuthErrors } from '@modules/auth/domain/errors';
import { hashToken } from '@modules/auth/domain/models/Tokens';
import type { PasswordResetToken } from '@modules/auth/domain/models/VerificationTokens';
import type { RefreshTokenRepository } from '@modules/auth/domain/repositories/RefreshTokenRepository';
import type { VerificationTokenRepository } from '@modules/auth/domain/repositories/VerificationTokenRepository';
import type { Accounts } from '@modules/users/contract/Accounts';
import type { UseCase } from '@shared/application/UseCase';
import { isNotFound } from '@shared/domain/exceptions/guards';
import type { TxManager } from '@shared/domain/providers/TxManager/TxManager';

/**
 * Spends a password reset token and sets the new password, atomically: a rejected password keeps the
 * token usable. A reset is how an account is taken back, so it also ends every session of the user
 * and spends the other reset links still pending.
 */
class ResetPasswordUseCase implements UseCase<ResetPasswordInput, void> {
  constructor(
    private readonly verifications: VerificationTokenRepository,
    private readonly accounts: Accounts,
    private readonly refreshTokens: RefreshTokenRepository,
    private readonly tx: TxManager,
  ) {}

  async execute(input: ResetPasswordInput): Promise<void> {
    if (!input.token || !input.newPassword) throw AuthErrors.missingResetFields();

    await this.tx.withinTx(async () => {
      const now = new Date();
      const token = await this.lock(input.token);
      token.consume(now);
      // The password policy runs first: a rejected password never spends the token, even without rollback.
      await this.accounts.resetPassword(token.userId, input.newPassword);
      await this.verifications.savePasswordResetToken(token);

      await this.verifications.invalidatePasswordResetTokens(token.userId, now);
      await this.refreshTokens.revokeAllForUser(token.userId, now);
    });
  }

  private async lock(raw: string): Promise<PasswordResetToken> {
    try {
      return await this.verifications.lockPasswordResetToken(hashToken(raw));
    } catch (error) {
      if (isNotFound(error)) throw AuthErrors.invalidOrExpiredVerificationToken();
      throw error;
    }
  }
}

export { ResetPasswordUseCase };
