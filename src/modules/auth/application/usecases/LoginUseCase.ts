import { ensureNotBlocked } from '@modules/auth/application/services/ensureNotBlocked';
import { SessionIssuer } from '@modules/auth/application/services/SessionIssuer';
import type { LoginInput, SessionOutput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { AuthErrors } from '@modules/auth/domain/errors';
import type { AuthPolicy } from '@modules/auth/domain/models/AuthPolicy';
import type { TokenProvider } from '@modules/auth/domain/providers/TokenProvider';
import type { RefreshTokenRepository } from '@modules/auth/domain/repositories/RefreshTokenRepository';
import type { BlockChecker } from '@modules/security/contract/SecurityContract';
import type { Accounts } from '@modules/users/contract/Accounts';
import type { UseCase } from '@shared/application/UseCase';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';

/** Verifies credentials and opens a new session (a new refresh token family). */
class LoginUseCase implements UseCase<LoginInput, SessionOutput> {
  private readonly sessions: SessionIssuer;

  constructor(
    private readonly accounts: Accounts,
    private readonly blocks: BlockChecker,
    tokens: TokenProvider,
    refreshTokens: RefreshTokenRepository,
    private readonly logger: LoggerProvider,
    private readonly policy: AuthPolicy,
  ) {
    this.sessions = new SessionIssuer(tokens, refreshTokens);
  }

  async execute(input: LoginInput): Promise<SessionOutput> {
    if (!input.email || !input.password) throw AuthErrors.missingCredentials();

    const account = await this.accounts.authenticate(input.email, input.password);
    // Checked after the password, so only the owner of the account learns why it was refused.
    if (this.policy.requireEmailVerification && !account.emailVerified) throw AuthErrors.emailNotVerified();
    await ensureNotBlocked(this.blocks, account.id);

    const now = new Date();
    const tokens = await this.sessions.issue(account, input.client, null, now);

    // Last access is informational: failing to store it must not fail the login.
    try {
      await this.accounts.recordAccess(account.id, now);
    } catch (error) {
      this.logger.warn('failed to update last access time', { userId: account.id, err: error });
    }

    return { account, tokens };
  }
}

export { LoginUseCase };
