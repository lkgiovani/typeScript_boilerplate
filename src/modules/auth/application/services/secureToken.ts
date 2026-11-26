import { randomBytes } from 'node:crypto';

const SECURE_TOKEN_BYTES = 32;

/** A 64-char hex string from a CSPRNG, for single-use links (email confirmation, password reset). */
function generateSecureToken(): string {
  return randomBytes(SECURE_TOKEN_BYTES).toString('hex');
}

export { generateSecureToken };
