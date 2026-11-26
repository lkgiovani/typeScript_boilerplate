interface UserSecurityBlockState {
  id: number;
  userId: number;
  reason: string;
  suspiciousActivityCount: number;
  blockedAt: Date;
  /** null = permanent. */
  blockedUntil: Date | null;
  unblockedAt: Date | null;
  unblockedBy: number | null;
  notes: string | null;
}

/** A temporary or permanent security block on an account. Only `id` is filled in by the repository. */
class UserSecurityBlock {
  id: number;
  readonly userId: number;
  readonly reason: string;
  readonly suspiciousActivityCount: number;
  readonly blockedAt: Date;
  readonly blockedUntil: Date | null;
  readonly unblockedAt: Date | null;
  readonly unblockedBy: number | null;
  readonly notes: string | null;

  private constructor(state: UserSecurityBlockState) {
    this.id = state.id;
    this.userId = state.userId;
    this.reason = state.reason;
    this.suspiciousActivityCount = state.suspiciousActivityCount;
    this.blockedAt = state.blockedAt;
    this.blockedUntil = state.blockedUntil;
    this.unblockedAt = state.unblockedAt;
    this.unblockedBy = state.unblockedBy;
    this.notes = state.notes;
  }

  /** A new, active block. */
  static create(
    params: Omit<UserSecurityBlockState, 'id' | 'unblockedAt' | 'unblockedBy' | 'notes'>,
  ): UserSecurityBlock {
    return new UserSecurityBlock({ ...params, id: 0, unblockedAt: null, unblockedBy: null, notes: null });
  }

  /** Rebuilds a block from storage. For repositories only. */
  static restore(state: UserSecurityBlockState): UserSecurityBlock {
    return new UserSecurityBlock(state);
  }

  /** Whether a temporary block has run its course. */
  expired(now: Date): boolean {
    return this.blockedUntil !== null && this.blockedUntil.getTime() < now.getTime();
  }
}

export { UserSecurityBlock, type UserSecurityBlockState };
