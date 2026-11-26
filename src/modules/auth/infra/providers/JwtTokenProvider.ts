import { randomUUID } from 'node:crypto';
import type { IssuedTokens, RefreshClaims, TokenClaims, TokenIdentity } from '@modules/auth/domain/models/Tokens';
import type { TokenProvider } from '@modules/auth/domain/providers/TokenProvider';
import { createSigner, createVerifier } from 'fast-jwt';

interface JwtTokenConfig {
  accessSecret: string;
  refreshSecret: string;
  accessExpiryMinutes: number;
  refreshExpiryDays: number;
  issuer: string;
}

/** Access token claims (same names as the Go boilerplate, so tokens are interchangeable). */
interface AccessPayload {
  user_id: number;
  email: string;
  admin: boolean;
  email_verified: boolean;
  jti: string;
  exp: number;
}

interface RefreshPayload {
  user_id: number;
  jti: string;
}

const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * MINUTE_MS;

const toSeconds = (ms: number) => Math.floor(ms / 1000);

function isAccessPayload(payload: unknown): payload is AccessPayload {
  const p = payload as Partial<AccessPayload> | null;
  return (
    typeof p?.user_id === 'number' &&
    typeof p.email === 'string' &&
    typeof p.admin === 'boolean' &&
    typeof p.email_verified === 'boolean' &&
    typeof p.jti === 'string' &&
    typeof p.exp === 'number'
  );
}

function isRefreshPayload(payload: unknown): payload is RefreshPayload {
  const p = payload as Partial<RefreshPayload> | null;
  return typeof p?.user_id === 'number' && typeof p.jti === 'string';
}

/**
 * HS256 JWTs with fast-jwt. The access token is short-lived and carries the identity; the refresh
 * token is long-lived, carries only the user id and its jti, and is signed with a different key.
 */
class JwtTokenProvider implements TokenProvider {
  private readonly signAccess;
  private readonly signRefresh;
  private readonly verifyAccess;
  private readonly verifyRefresh;

  constructor(private readonly config: JwtTokenConfig) {
    // Registered claims (iat, nbf, exp, iss, jti) are written explicitly in the payload.
    this.signAccess = createSigner({ key: config.accessSecret, algorithm: 'HS256', noTimestamp: true });
    this.signRefresh = createSigner({ key: config.refreshSecret, algorithm: 'HS256', noTimestamp: true });

    const verifierOptions = { algorithms: ['HS256' as const], allowedIss: config.issuer, requiredClaims: ['exp'] };
    this.verifyAccess = createVerifier({ ...verifierOptions, key: config.accessSecret });
    this.verifyRefresh = createVerifier({ ...verifierOptions, key: config.refreshSecret });
  }

  issue(identity: TokenIdentity): IssuedTokens {
    const now = Date.now();
    const issuedAt = toSeconds(now);
    const accessLifetimeMs = this.config.accessExpiryMinutes * MINUTE_MS;
    const refreshExpiresAt = new Date(now + this.config.refreshExpiryDays * DAY_MS);
    const refreshTokenId = randomUUID();
    const registered = { iat: issuedAt, nbf: issuedAt, iss: this.config.issuer };

    const accessToken = this.signAccess({
      user_id: identity.userId,
      email: identity.email,
      admin: identity.admin,
      email_verified: identity.emailVerified,
      ...registered,
      exp: toSeconds(now + accessLifetimeMs),
      jti: randomUUID(),
    });

    const refreshToken = this.signRefresh({
      user_id: identity.userId,
      ...registered,
      exp: toSeconds(refreshExpiresAt.getTime()),
      jti: refreshTokenId,
    });

    return { accessToken, accessExpiresInMs: accessLifetimeMs, refreshToken, refreshTokenId, refreshExpiresAt };
  }

  validateAccessToken(token: string): TokenClaims {
    const payload: unknown = this.verifyAccess(token);
    if (!isAccessPayload(payload)) throw new Error('invalid access token claims');

    return {
      userId: payload.user_id,
      email: payload.email,
      admin: payload.admin,
      emailVerified: payload.email_verified,
      tokenId: payload.jti,
      expiresAt: new Date(payload.exp * 1000),
    };
  }

  validateRefreshToken(token: string): RefreshClaims {
    const payload: unknown = this.verifyRefresh(token);
    if (!isRefreshPayload(payload)) throw new Error('invalid refresh token claims');
    return { userId: payload.user_id, tokenId: payload.jti };
  }
}

export { type JwtTokenConfig, JwtTokenProvider };
