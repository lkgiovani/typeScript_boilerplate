import type { LogoutInput } from '@modules/auth/application/usecases/DTOs/AuthDTOs';
import { AuthErrors } from '@modules/auth/domain/errors';
import type { TokenBlacklist } from '@modules/auth/domain/providers/TokenProvider';
import type { RefreshTokenRepository } from '@modules/auth/domain/repositories/RefreshTokenRepository';
import type { UseCase } from '@shared/application/UseCase';

/** Revokes the current access token and every refresh token of the user. */
class LogoutUseCase implements UseCase<LogoutInput, void> {
  constructor(
    private readonly blacklist: TokenBlacklist,
    private readonly refreshTokens: RefreshTokenRepository,
  ) {}

  async execute(input: LogoutInput): Promise<void> {
    if (!input.userId || !input.tokenId) throw AuthErrors.missingLogoutFields();

    const now = new Date();

    // The access token stays blacklisted for as long as it would still be valid.
    const ttlMs = input.tokenExpiresAt.getTime() - now.getTime();
    if (ttlMs > 0) {
      try {
        await this.blacklist.revoke(input.tokenId, ttlMs);
      } catch (error) {
        throw AuthErrors.failedToBlacklistToken().withCause(error);
      }
    }

    await this.refreshTokens.revokeAllForUser(input.userId, now);
  }
}

export { LogoutUseCase };
