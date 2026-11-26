import { AuthErrors } from '@modules/auth/domain/errors';
import type { BlockChecker } from '@modules/security/contract/SecurityContract';

/** Rejects accounts under a security block (403). */
async function ensureNotBlocked(blocks: BlockChecker, userId: number): Promise<void> {
  const status = await blocks.isBlocked(userId);
  if (status.blocked) throw AuthErrors.accountBlocked(status.reason);
}

export { ensureNotBlocked };
