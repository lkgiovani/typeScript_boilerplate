import type { ClientInfo, TokensOutput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { AuthErrors } from '@modules/auth/domain/errors';
import { RefreshToken, type RefreshTokenParams } from '@modules/auth/domain/models/RefreshToken';
import type { IssuedTokens } from '@modules/auth/domain/models/Tokens';
import type { TokenProvider } from '@modules/auth/domain/providers/TokenProvider';
import type { RefreshTokenRepository } from '@modules/auth/domain/repositories/RefreshTokenRepository';
import type { Account } from '@modules/users/contract/Accounts';

/** Signs a token pair for an account and tracks its refresh token. Shared by registration, login and refresh. */
class SessionIssuer {
  constructor(
    private readonly tokens: TokenProvider,
    private readonly refreshTokens: RefreshTokenRepository,
  ) {}

  /** Signs the tokens and stores the refresh token. With `previous` the new token continues its family. */
  async issue(account: Account, client: ClientInfo, previous: RefreshToken | null, now: Date): Promise<TokensOutput> {
    let issued: IssuedTokens;
    try {
      issued = this.tokens.issue({
        userId: account.id,
        email: account.email,
        admin: account.admin,
        emailVerified: account.emailVerified,
      });
    } catch (error) {
      throw AuthErrors.failedToGenerateTokens().withCause(error);
    }

    const params: RefreshTokenParams = {
      userId: account.id,
      userEmail: account.email,
      deviceId: client.deviceId,
      jti: issued.refreshTokenId,
      rawToken: issued.refreshToken,
      expiresAt: issued.refreshExpiresAt,
      userAgent: client.userAgent,
      ipAddress: client.ipAddress,
    };
    const refreshToken = previous ? previous.successor(params, now) : RefreshToken.issue(params, now);
    await this.refreshTokens.add(refreshToken);

    return {
      accessToken: issued.accessToken,
      refreshToken: issued.refreshToken,
      expiresIn: Math.floor(issued.accessExpiresInMs / 1000),
    };
  }
}

export { SessionIssuer };
