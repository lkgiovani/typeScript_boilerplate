import { AuthErrors } from '../errors';
import { hashToken } from './Tokens';

/** Used when the client does not identify its device. */
const UNKNOWN_DEVICE = 'unknown';

/** The persisted state of a RefreshToken. */
interface RefreshTokenSnapshot {
  id: string;
  userId: number;
  userEmail: string;
  deviceId: string;
  jti: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  createdAt: Date;
  used: boolean;
  usedAt: Date | null;
  rotatedFrom: string | null;
  revokedAt: Date | null;
  userAgent: string | null;
  ipAddress: string | null;
}

/** A signed refresh token to be tracked. */
interface RefreshTokenParams {
  userId: number;
  userEmail: string;
  deviceId: string;
  jti: string;
  rawToken: string;
  expiresAt: Date;
  userAgent: string;
  ipAddress: string;
}

const nullIfEmpty = (value: string): string | null => (value === '' ? null : value);

/**
 * One link in a rotation chain ("family"). Each token can be exchanged exactly once; presenting an
 * already used token is treated as theft and condemns the whole family.
 */
class RefreshToken {
  private constructor(private state: RefreshTokenSnapshot) {}

  /** Starts a new family (sign-in or registration). */
  static issue(params: RefreshTokenParams, now: Date): RefreshToken {
    return RefreshToken.create(params, crypto.randomUUID(), null, now);
  }

  /** Rebuilds a token from storage. For repositories only. */
  static restore(snapshot: RefreshTokenSnapshot): RefreshToken {
    return new RefreshToken({ ...snapshot });
  }

  private static create(
    params: RefreshTokenParams,
    familyId: string,
    rotatedFrom: string | null,
    now: Date,
  ): RefreshToken {
    return new RefreshToken({
      id: crypto.randomUUID(),
      userId: params.userId,
      userEmail: params.userEmail,
      deviceId: params.deviceId || UNKNOWN_DEVICE,
      jti: params.jti,
      familyId,
      tokenHash: hashToken(params.rawToken),
      expiresAt: params.expiresAt,
      createdAt: now,
      used: false,
      usedAt: null,
      rotatedFrom,
      revokedAt: null,
      userAgent: nullIfEmpty(params.userAgent),
      ipAddress: nullIfEmpty(params.ipAddress),
    });
  }

  /** The state to be persisted. */
  snapshot(): RefreshTokenSnapshot {
    return { ...this.state };
  }

  get id(): string {
    return this.state.id;
  }

  get userId(): number {
    return this.state.userId;
  }

  get familyId(): string {
    return this.state.familyId;
  }

  get deviceId(): string {
    return this.state.deviceId;
  }

  get isRevoked(): boolean {
    return this.state.revokedAt !== null;
  }

  get isUsed(): boolean {
    return this.state.used;
  }

  /** Whether presenting this token now replays an already exchanged one: the signal that the family was stolen. */
  replayDetected(): boolean {
    return this.state.used && !this.isRevoked;
  }

  /**
   * Exchanges the token. Fails when it was revoked or already exchanged; in the latter case the caller
   * must revoke the family (see `replayDetected`).
   */
  consume(now: Date): void {
    if (this.isRevoked) throw AuthErrors.refreshTokenRevoked();
    if (this.state.used) throw AuthErrors.tokenReuseDetected();
    this.state.used = true;
    this.state.usedAt = now;
  }

  /** The token that replaces this one: same family, linked to it. An empty device keeps the predecessor's. */
  successor(params: RefreshTokenParams, now: Date): RefreshToken {
    const deviceId =
      params.deviceId === '' || params.deviceId === UNKNOWN_DEVICE ? this.state.deviceId : params.deviceId;
    return RefreshToken.create({ ...params, deviceId }, this.state.familyId, this.state.id, now);
  }
}

export { RefreshToken, type RefreshTokenParams, type RefreshTokenSnapshot, UNKNOWN_DEVICE };
