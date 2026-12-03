import { generateSecureToken } from '@modules/auth/application/services/secureToken';
import type { ResendVerificationInput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { AuthErrors } from '@modules/auth/domain/errors';
import { EmailVerificationToken } from '@modules/auth/domain/models/VerificationTokens';
import type { VerificationMailer } from '@modules/auth/domain/providers/TokenProvider';
import type { VerificationTokenRepository } from '@modules/auth/domain/repositories/VerificationTokenRepository';
import type { Account, Accounts } from '@modules/users/contract/Accounts';
import type { UseCase } from '@shared/application/UseCase';
import { isNotFound } from '@shared/domain/exceptions/guards';
import type { BackgroundTasks } from '@shared/domain/providers/BackgroundTasks/BackgroundTasks';

/**
 * Emails a new confirmation link to an account that is not verified yet. Like "forgot password", the
 * answer and its timing are the same for every email: unknown, verified and disabled accounts are
 * skipped in silence.
 */
class ResendVerificationUseCase implements UseCase<ResendVerificationInput, void> {
  constructor(
    private readonly accounts: Accounts,
    private readonly verifications: VerificationTokenRepository,
    private readonly mailer: VerificationMailer,
    private readonly background: BackgroundTasks,
  ) {}

  async execute(input: ResendVerificationInput): Promise<void> {
    if (!input.email) throw AuthErrors.missingForgotEmail();

    this.background.run('auth.resend_verification.deliver', () => this.deliver(input.email));
  }

  private async deliver(email: string): Promise<void> {
    let account: Account;
    try {
      account = await this.accounts.getByEmail(email);
    } catch (error) {
      if (isNotFound(error)) return;
      throw error;
    }
    if (!account.active || account.emailVerified) return;

    let confirmationToken: string;
    try {
      confirmationToken = generateSecureToken();
    } catch (error) {
      throw AuthErrors.failedToGenerateVerificationToken().withCause(error);
    }

    await this.verifications.addEmailToken(
      EmailVerificationToken.create(account.id, account.email, confirmationToken, new Date()),
    );
    await this.mailer.sendEmailConfirmation({ name: account.name, email: account.email }, confirmationToken);
  }
}

export { ResendVerificationUseCase };
