import { AuthErrors } from '../errors';
import { hashToken } from './Tokens';

const HOUR_MS = 60 * 60 * 1000;

/** How long an email confirmation link is valid. */
const EMAIL_VERIFICATION_TTL_MS = 24 * HOUR_MS;
/** How long a password reset link is valid. */
const PASSWORD_RESET_TTL_MS = HOUR_MS;

function ensureUsable(used: boolean, expiresAt: Date, now: Date): void {
  if (used) throw AuthErrors.tokenAlreadyUsed();
  if (now.getTime() > expiresAt.getTime()) throw AuthErrors.tokenExpired();
}

interface EmailVerificationTokenSnapshot {
  id: number;
  userId: number;
  email: string;
  /** SHA-256 of the token. The token itself exists only in the emailed link. */
  tokenHash: string;
  expiresAt: Date;
  verifiedAt: Date | null;
  used: boolean;
  createdAt: Date;
}

/** A single-use token that proves ownership of an email. Only its digest is stored. */
class EmailVerificationToken {
  private constructor(private state: EmailVerificationTokenSnapshot) {}

  static create(userId: number, email: string, rawToken: string, now: Date): EmailVerificationToken {
    return new EmailVerificationToken({
      id: 0,
      userId,
      email,
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(now.getTime() + EMAIL_VERIFICATION_TTL_MS),
      verifiedAt: null,
      used: false,
      createdAt: now,
    });
  }

  static restore(snapshot: EmailVerificationTokenSnapshot): EmailVerificationToken {
    return new EmailVerificationToken({ ...snapshot });
  }

  snapshot(): EmailVerificationTokenSnapshot {
    return { ...this.state };
  }

  get userId(): number {
    return this.state.userId;
  }

  /** Spends the token: it must be unused and not expired. */
  consume(now: Date): void {
    ensureUsable(this.state.used, this.state.expiresAt, now);
    this.state.used = true;
    this.state.verifiedAt = now;
  }
}

interface PasswordResetTokenSnapshot {
  id: number;
  userId: number;
  email: string;
  /** SHA-256 of the token. The token itself exists only in the emailed link. */
  tokenHash: string;
  expiresAt: Date;
  used: boolean;
  usedAt: Date | null;
  createdAt: Date;
}

/** A single-use token that authorizes a password reset. Only its digest is stored. */
class PasswordResetToken {
  private constructor(private state: PasswordResetTokenSnapshot) {}

  static create(userId: number, email: string, rawToken: string, now: Date): PasswordResetToken {
    return new PasswordResetToken({
      id: 0,
      userId,
      email,
      tokenHash: hashToken(rawToken),
      expiresAt: new Date(now.getTime() + PASSWORD_RESET_TTL_MS),
      used: false,
      usedAt: null,
      createdAt: now,
    });
  }

  static restore(snapshot: PasswordResetTokenSnapshot): PasswordResetToken {
    return new PasswordResetToken({ ...snapshot });
  }

  snapshot(): PasswordResetTokenSnapshot {
    return { ...this.state };
  }

  get userId(): number {
    return this.state.userId;
  }

  /** Spends the token: it must be unused and not expired. */
  consume(now: Date): void {
    ensureUsable(this.state.used, this.state.expiresAt, now);
    this.state.used = true;
    this.state.usedAt = now;
  }
}

export {
  EMAIL_VERIFICATION_TTL_MS,
  EmailVerificationToken,
  type EmailVerificationTokenSnapshot,
  PASSWORD_RESET_TTL_MS,
  PasswordResetToken,
  type PasswordResetTokenSnapshot,
};
