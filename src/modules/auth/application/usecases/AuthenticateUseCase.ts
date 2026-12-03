import { ensureNotBlocked } from '@modules/auth/application/services/ensureNotBlocked';
import type { AuthenticateInput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { AuthErrors } from '@modules/auth/domain/errors';
import type { TokenClaims } from '@modules/auth/domain/models/Tokens';
import type { TokenBlacklist, TokenProvider } from '@modules/auth/domain/providers/TokenProvider';
import type { BlockChecker } from '@modules/security/contract/SecurityContract';
import type { Account, Accounts } from '@modules/users/contract/Accounts';
import type { UseCase } from '@shared/application/UseCase';
import { isNotFound } from '@shared/domain/exceptions/guards';

/** Turns an access token into the identity of the caller. The HTTP hook runs it on every protected request. */
class AuthenticateUseCase implements UseCase<AuthenticateInput, TokenClaims> {
  constructor(
    private readonly tokens: TokenProvider,
    private readonly blacklist: TokenBlacklist,
    private readonly blocks: BlockChecker,
    private readonly accounts: Accounts,
  ) {}

  async execute(input: AuthenticateInput): Promise<TokenClaims> {
    if (!input.accessToken) throw AuthErrors.missingAuthToken();

    let claims: TokenClaims;
    try {
      claims = this.tokens.validateAccessToken(input.accessToken);
    } catch {
      throw AuthErrors.invalidOrExpiredAuthToken();
    }

    let revoked: boolean;
    try {
      revoked = await this.blacklist.isRevoked(claims.tokenId);
    } catch (error) {
      throw AuthErrors.failedToCheckBlacklist().withCause(error);
    }
    if (revoked) throw AuthErrors.tokenRevoked();

    const account = await this.account(claims.userId);
    if (!account.active) throw AuthErrors.accountDisabled();
    await ensureNotBlocked(this.blocks, claims.userId);

    // The token only says who is calling. What the caller may do comes from the account as it is now:
    // a demoted administrator or a disabled account loses access at once, not when the token expires.
    return { ...claims, email: account.email, admin: account.admin, emailVerified: account.emailVerified };
  }

  private async account(userId: number): Promise<Account> {
    try {
      return await this.accounts.get(userId);
    } catch (error) {
      if (isNotFound(error)) throw AuthErrors.userNotFoundForAuth();
      throw error;
    }
  }
}

export { AuthenticateUseCase };
