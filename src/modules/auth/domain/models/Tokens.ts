import { createHash } from 'node:crypto';

/** Who a session belongs to: what the access token carries besides its own id and expiry. */
interface TokenIdentity {
  userId: number;
  email: string;
  admin: boolean;
  emailVerified: boolean;
}

/** The claims of a validated access token. */
interface TokenClaims extends TokenIdentity {
  tokenId: string;
  expiresAt: Date;
}

/** The claims of a validated refresh token. */
interface RefreshClaims {
  userId: number;
  tokenId: string;
}

/** A freshly signed access + refresh pair, with what the application needs to track the refresh token. */
interface IssuedTokens {
  accessToken: string;
  accessExpiresInMs: number;
  refreshToken: string;
  refreshTokenId: string;
  refreshExpiresAt: Date;
}

/** The digest under which a raw token is stored. Raw tokens (refresh, confirmation, reset) are never persisted. */
function hashToken(raw: string): string {
  return createHash('sha256').update(raw).digest('hex');
}

export { hashToken, type IssuedTokens, type RefreshClaims, type TokenClaims, type TokenIdentity };
