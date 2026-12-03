import { generateSecureToken } from '@modules/auth/application/services/secureToken';
import type { ForgotPasswordInput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { AuthErrors } from '@modules/auth/domain/errors';
import { PasswordResetToken } from '@modules/auth/domain/models/VerificationTokens';
import type { VerificationMailer } from '@modules/auth/domain/providers/TokenProvider';
import type { VerificationTokenRepository } from '@modules/auth/domain/repositories/VerificationTokenRepository';
import type { Account, Accounts } from '@modules/users/contract/Accounts';
import type { UseCase } from '@shared/application/UseCase';
import { isNotFound } from '@shared/domain/exceptions/guards';
import type { BackgroundTasks } from '@shared/domain/providers/BackgroundTasks/BackgroundTasks';

/**
 * Creates a password reset token and emails the link. The endpoint cannot be used to find out which
 * accounts exist: the answer is the same for every email, and the lookup, the token and the email run
 * after it, so the response time is the same too.
 */
class ForgotPasswordUseCase implements UseCase<ForgotPasswordInput, void> {
  constructor(
    private readonly accounts: Accounts,
    private readonly verifications: VerificationTokenRepository,
    private readonly mailer: VerificationMailer,
    private readonly background: BackgroundTasks,
  ) {}

  async execute(input: ForgotPasswordInput): Promise<void> {
    if (!input.email) throw AuthErrors.missingForgotEmail();

    this.background.run('auth.forgot_password.deliver', () => this.deliver(input.email));
  }

  private async deliver(email: string): Promise<void> {
    let account: Account;
    try {
      account = await this.accounts.getByEmail(email);
    } catch (error) {
      if (isNotFound(error)) return;
      throw error;
    }
    // A disabled account cannot sign in: a new password would be of no use to it.
    if (!account.active) return;

    let resetToken: string;
    try {
      resetToken = generateSecureToken();
    } catch (error) {
      throw AuthErrors.failedToGenerateResetToken().withCause(error);
    }

    await this.verifications.addPasswordResetToken(
      PasswordResetToken.create(account.id, account.email, resetToken, new Date()),
    );
    await this.mailer.sendPasswordReset({ name: account.name, email: account.email }, resetToken);
  }
}

export { ForgotPasswordUseCase };
