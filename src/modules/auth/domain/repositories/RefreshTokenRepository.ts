import type { RefreshToken } from '../models/RefreshToken';

/** Stores the refresh token rotation chains. */
interface RefreshTokenRepository {
  add(token: RefreshToken): Promise<void>;
  save(token: RefreshToken): Promise<void>;
  /**
   * Loads a token and locks it until the surrounding transaction ends, so concurrent exchanges of the
   * same token are serialized. Must run inside `TxManager.withinTx`. NOT_FOUND when no token has that hash.
   */
  lockByTokenHash(tokenHash: string): Promise<RefreshToken>;
  revokeFamily(familyId: string, at: Date): Promise<void>;
  revokeAllForUser(userId: number, at: Date): Promise<void>;
}

export type { RefreshTokenRepository };
