import { generateSecureToken } from '@modules/auth/application/services/secureToken';
import type { ForgotPasswordInput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { AuthErrors } from '@modules/auth/domain/errors';
import { PasswordResetToken } from '@modules/auth/domain/models/VerificationTokens';
import type { VerificationMailer } from '@modules/auth/domain/providers/TokenProvider';
import type { VerificationTokenRepository } from '@modules/auth/domain/repositories/VerificationTokenRepository';
import type { Account, Accounts } from '@modules/users/contract/Accounts';
import type { UseCase } from '@shared/application/UseCase';
import { isNotFound } from '@shared/domain/exceptions/guards';

/**
 * Creates a password reset token and emails the link. Unknown emails succeed silently, so the endpoint
 * cannot be used to find out which accounts exist.
 */
class ForgotPasswordUseCase implements UseCase<ForgotPasswordInput, void> {
  constructor(
    private readonly accounts: Accounts,
    private readonly verifications: VerificationTokenRepository,
    private readonly mailer: VerificationMailer,
  ) {}

  async execute(input: ForgotPasswordInput): Promise<void> {
    if (!input.email) throw AuthErrors.missingForgotEmail();

    let account: Account;
    try {
      account = await this.accounts.getByEmail(input.email);
    } catch (error) {
      if (isNotFound(error)) return;
      throw error;
    }

    let resetToken: string;
    try {
      resetToken = generateSecureToken();
    } catch (error) {
      throw AuthErrors.failedToGenerateResetToken().withCause(error);
    }

    await this.verifications.addPasswordResetToken(
      PasswordResetToken.create(account.id, account.email, resetToken, new Date()),
    );

    try {
      await this.mailer.sendPasswordReset({ name: account.name, email: account.email }, resetToken);
    } catch (error) {
      throw AuthErrors.failedToSendResetEmail().withCause(error);
    }
  }
}

export { ForgotPasswordUseCase };
