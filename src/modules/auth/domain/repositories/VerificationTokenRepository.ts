import type { EmailVerificationToken, PasswordResetToken } from '../models/VerificationTokens';

/**
 * Stores the single-use email confirmation and password reset tokens. The `lock*` methods load a token
 * and lock it until the surrounding transaction ends (call them inside `TxManager.withinTx`); they throw
 * NOT_FOUND when the token does not exist.
 */
interface VerificationTokenRepository {
  addEmailToken(token: EmailVerificationToken): Promise<void>;
  lockEmailToken(token: string): Promise<EmailVerificationToken>;
  saveEmailToken(token: EmailVerificationToken): Promise<void>;

  addPasswordResetToken(token: PasswordResetToken): Promise<void>;
  lockPasswordResetToken(token: string): Promise<PasswordResetToken>;
  savePasswordResetToken(token: PasswordResetToken): Promise<void>;
}

export type { VerificationTokenRepository };
