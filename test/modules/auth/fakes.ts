import { AuthErrors } from '@modules/auth/domain/errors';
import { RefreshToken } from '@modules/auth/domain/models/RefreshToken';
import { EmailVerificationToken, PasswordResetToken } from '@modules/auth/domain/models/VerificationTokens';
import type { RefreshTokenRepository } from '@modules/auth/domain/repositories/RefreshTokenRepository';
import type { VerificationTokenRepository } from '@modules/auth/domain/repositories/VerificationTokenRepository';
import type {
  Activity,
  ActivityReporter,
  BlockChecker,
  BlockStatus,
} from '@modules/security/contract/SecurityContract';

class InMemoryRefreshTokenRepository implements RefreshTokenRepository {
  readonly rows = new Map<string, RefreshToken>();

  async add(token: RefreshToken): Promise<void> {
    this.rows.set(token.id, RefreshToken.restore(token.snapshot()));
  }

  async save(token: RefreshToken): Promise<void> {
    if (!this.rows.has(token.id)) throw AuthErrors.refreshTokenStorageNotFound();
    this.rows.set(token.id, RefreshToken.restore(token.snapshot()));
  }

  async lockByTokenHash(tokenHash: string): Promise<RefreshToken> {
    const token = [...this.rows.values()].find(row => row.snapshot().tokenHash === tokenHash);
    if (!token) throw AuthErrors.refreshTokenStorageNotFound();
    return RefreshToken.restore(token.snapshot());
  }

  async revokeFamily(familyId: string, at: Date): Promise<void> {
    this.revokeWhere(token => token.familyId === familyId, at);
  }

  async revokeAllForUser(userId: number, at: Date): Promise<void> {
    this.revokeWhere(token => token.userId === userId, at);
  }

  private revokeWhere(match: (token: RefreshToken) => boolean, at: Date): void {
    for (const token of this.rows.values()) {
      if (match(token) && !token.isRevoked) {
        this.rows.set(token.id, RefreshToken.restore({ ...token.snapshot(), revokedAt: at }));
      }
    }
  }
}

class InMemoryVerificationTokenRepository implements VerificationTokenRepository {
  /** Keyed by token hash, as stored. */
  readonly emailTokens = new Map<string, EmailVerificationToken>();
  readonly resetTokens = new Map<string, PasswordResetToken>();

  async addEmailToken(token: EmailVerificationToken): Promise<void> {
    this.emailTokens.set(token.snapshot().tokenHash, token);
  }

  async lockEmailToken(tokenHash: string): Promise<EmailVerificationToken> {
    const found = this.emailTokens.get(tokenHash);
    if (!found) throw AuthErrors.emailVerificationTokenNotFound();
    return EmailVerificationToken.restore(found.snapshot());
  }

  async saveEmailToken(token: EmailVerificationToken): Promise<void> {
    this.emailTokens.set(token.snapshot().tokenHash, token);
  }

  async invalidateEmailTokens(userId: number, at: Date): Promise<void> {
    for (const [hash, token] of this.emailTokens) {
      const snapshot = token.snapshot();
      if (snapshot.userId === userId && !snapshot.used) {
        this.emailTokens.set(hash, EmailVerificationToken.restore({ ...snapshot, used: true, verifiedAt: at }));
      }
    }
  }

  async addPasswordResetToken(token: PasswordResetToken): Promise<void> {
    this.resetTokens.set(token.snapshot().tokenHash, token);
  }

  async lockPasswordResetToken(tokenHash: string): Promise<PasswordResetToken> {
    const found = this.resetTokens.get(tokenHash);
    if (!found) throw AuthErrors.passwordResetTokenNotFound();
    return PasswordResetToken.restore(found.snapshot());
  }

  async savePasswordResetToken(token: PasswordResetToken): Promise<void> {
    this.resetTokens.set(token.snapshot().tokenHash, token);
  }

  async invalidatePasswordResetTokens(userId: number, at: Date): Promise<void> {
    for (const [hash, token] of this.resetTokens) {
      const snapshot = token.snapshot();
      if (snapshot.userId === userId && !snapshot.used) {
        this.resetTokens.set(hash, PasswordResetToken.restore({ ...snapshot, used: true, usedAt: at }));
      }
    }
  }
}

function fakeBlockChecker(status: Partial<BlockStatus> = {}): BlockChecker {
  return { isBlocked: async () => ({ blocked: false, reason: '', blockedUntil: null, ...status }) };
}

function fakeReporter(): ActivityReporter & { reported: Activity[] } {
  const reported: Activity[] = [];
  return {
    reported,
    report: async activity => {
      reported.push(activity);
    },
  };
}

export { fakeBlockChecker, fakeReporter, InMemoryRefreshTokenRepository, InMemoryVerificationTokenRepository };
