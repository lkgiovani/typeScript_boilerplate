import { SessionIssuer } from '@modules/auth/application/services/SessionIssuer';
import { generateSecureToken } from '@modules/auth/application/services/secureToken';
import type { RegisterInput, SessionOutput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { AuthErrors } from '@modules/auth/domain/errors';
import { EmailVerificationToken } from '@modules/auth/domain/models/VerificationTokens';
import type { TokenProvider, VerificationMailer } from '@modules/auth/domain/providers/TokenProvider';
import type { RefreshTokenRepository } from '@modules/auth/domain/repositories/RefreshTokenRepository';
import type { VerificationTokenRepository } from '@modules/auth/domain/repositories/VerificationTokenRepository';
import type { Accounts } from '@modules/users/contract/Accounts';
import type { UseCase } from '@shared/application/UseCase';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';
import type { TxManager } from '@shared/domain/providers/TxManager/TxManager';

/** Creates the account, opens its first session and sends the email confirmation link. */
class RegisterUseCase implements UseCase<RegisterInput, SessionOutput> {
  private readonly sessions: SessionIssuer;

  constructor(
    private readonly accounts: Accounts,
    tokens: TokenProvider,
    refreshTokens: RefreshTokenRepository,
    private readonly verifications: VerificationTokenRepository,
    private readonly mailer: VerificationMailer,
    private readonly tx: TxManager,
    private readonly logger: LoggerProvider,
  ) {
    this.sessions = new SessionIssuer(tokens, refreshTokens);
  }

  async execute(input: RegisterInput): Promise<SessionOutput> {
    if (!input.name || !input.email || !input.password) throw AuthErrors.missingRegistrationFields();

    let confirmationToken: string;
    try {
      confirmationToken = generateSecureToken();
    } catch (error) {
      throw AuthErrors.failedToGenerateVerificationToken().withCause(error);
    }

    const now = new Date();

    // Account, first session and confirmation token are created together or not at all.
    const session = await this.tx.withinTx(async (): Promise<SessionOutput> => {
      const account = await this.accounts.register({ name: input.name, email: input.email, password: input.password });
      const tokens = await this.sessions.issue(account, input.client, null, now);
      await this.verifications.addEmailToken(
        EmailVerificationToken.create(account.id, account.email, confirmationToken, now),
      );
      return { account, tokens };
    });

    // The email goes out only after the commit; a broken SMTP must not undo the registration.
    try {
      await this.mailer.sendEmailConfirmation(
        { name: session.account.name, email: session.account.email },
        confirmationToken,
      );
    } catch (error) {
      this.logger.warn('failed to send verification email', { userId: session.account.id, err: error });
    }

    return session;
  }
}

export { RegisterUseCase };
