import { ensureNotBlocked } from '@modules/auth/application/services/ensureNotBlocked';
import type { AuthenticateInput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { AuthErrors } from '@modules/auth/domain/errors';
import type { TokenClaims } from '@modules/auth/domain/models/Tokens';
import type { TokenBlacklist, TokenProvider } from '@modules/auth/domain/providers/TokenProvider';
import type { BlockChecker } from '@modules/security/contract/SecurityContract';
import type { UseCase } from '@shared/application/UseCase';

/** Turns an access token into the identity of the caller. The HTTP hook runs it on every protected request. */
class AuthenticateUseCase implements UseCase<AuthenticateInput, TokenClaims> {
  constructor(
    private readonly tokens: TokenProvider,
    private readonly blacklist: TokenBlacklist,
    private readonly blocks: BlockChecker,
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

    await ensureNotBlocked(this.blocks, claims.userId);
    return claims;
  }
}

export { AuthenticateUseCase };
