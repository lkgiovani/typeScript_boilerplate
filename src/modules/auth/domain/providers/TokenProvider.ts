import type { IssuedTokens, RefreshClaims, TokenClaims, TokenIdentity } from '../models/Tokens';

/** Signs and verifies the tokens of a session. Validation methods throw when the token is not acceptable. */
interface TokenProvider {
  /** Signs a new access + refresh pair for the given identity. */
  issue(identity: TokenIdentity): IssuedTokens;
  validateAccessToken(token: string): TokenClaims;
  validateRefreshToken(token: string): RefreshClaims;
}

/** Remembers access tokens revoked before their expiry. */
interface TokenBlacklist {
  /** Rejects `tokenId` for `ttlMs` (the remaining lifetime of the token). */
  revoke(tokenId: string, ttlMs: number): Promise<void>;
  isRevoked(tokenId: string): Promise<boolean>;
}

/** Who receives an account email. */
interface Recipient {
  name: string;
  email: string;
}

/** Delivers the links that carry single-use tokens. */
interface VerificationMailer {
  sendEmailConfirmation(to: Recipient, token: string): Promise<void>;
  sendPasswordReset(to: Recipient, token: string): Promise<void>;
}

export type { Recipient, TokenBlacklist, TokenProvider, VerificationMailer };
