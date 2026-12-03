import type { EmailVerificationToken, PasswordResetToken } from '../models/VerificationTokens';

/**
 * Stores the single-use email confirmation and password reset tokens, by their digest (`hashToken`).
 * The `lock*` methods load a token and lock it until the surrounding transaction ends (call them inside
 * `TxManager.withinTx`); they throw NOT_FOUND when the token does not exist.
 */
interface VerificationTokenRepository {
  addEmailToken(token: EmailVerificationToken): Promise<void>;
  lockEmailToken(tokenHash: string): Promise<EmailVerificationToken>;
  saveEmailToken(token: EmailVerificationToken): Promise<void>;
  /** Spends every pending confirmation token of the user. */
  invalidateEmailTokens(userId: number, at: Date): Promise<void>;

  addPasswordResetToken(token: PasswordResetToken): Promise<void>;
  lockPasswordResetToken(tokenHash: string): Promise<PasswordResetToken>;
  savePasswordResetToken(token: PasswordResetToken): Promise<void>;
  /** Spends every pending reset token of the user: once the password changed, no older link may change it again. */
  invalidatePasswordResetTokens(userId: number, at: Date): Promise<void>;
}

export type { VerificationTokenRepository };
