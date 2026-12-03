import type { ConfirmEmailInput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { AuthErrors } from '@modules/auth/domain/errors';
import { hashToken } from '@modules/auth/domain/models/Tokens';
import type { EmailVerificationToken } from '@modules/auth/domain/models/VerificationTokens';
import type { VerificationTokenRepository } from '@modules/auth/domain/repositories/VerificationTokenRepository';
import type { Accounts } from '@modules/users/contract/Accounts';
import type { UseCase } from '@shared/application/UseCase';
import { isNotFound } from '@shared/domain/exceptions/guards';
import type { TxManager } from '@shared/domain/providers/TxManager/TxManager';

/** Spends an email verification token and marks the account email as verified, atomically. */
class ConfirmEmailUseCase implements UseCase<ConfirmEmailInput, void> {
  constructor(
    private readonly verifications: VerificationTokenRepository,
    private readonly accounts: Accounts,
    private readonly tx: TxManager,
  ) {}

  async execute(input: ConfirmEmailInput): Promise<void> {
    if (!input.token) throw AuthErrors.missingToken();

    await this.tx.withinTx(async () => {
      const now = new Date();
      const token = await this.lock(input.token);
      token.consume(now);
      await this.verifications.saveEmailToken(token);
      await this.accounts.confirmEmail(token.userId);
      // Links sent again in the meantime have nothing left to confirm.
      await this.verifications.invalidateEmailTokens(token.userId, now);
    });
  }

  private async lock(raw: string): Promise<EmailVerificationToken> {
    try {
      return await this.verifications.lockEmailToken(hashToken(raw));
    } catch (error) {
      if (isNotFound(error)) throw AuthErrors.invalidOrExpiredVerificationToken();
      throw error;
    }
  }
}

export { ConfirmEmailUseCase };
