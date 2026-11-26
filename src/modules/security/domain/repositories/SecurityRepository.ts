import type { Severity, SuspiciousActivity } from '../models/SuspiciousActivity';
import type { UserSecurityBlock } from '../models/UserSecurityBlock';

/** Stores suspicious activities and account blocks. */
interface SecurityRepository {
  /** Fills `activity.id`. */
  createSuspiciousActivity(activity: SuspiciousActivity): Promise<void>;
  countByUserAndSeverity(userId: number, severity: Severity, since: Date): Promise<number>;
  /** Fills `block.id`. Throws `AlreadyBlockedException` when the user already has an active block. */
  blockUser(block: UserSecurityBlock): Promise<void>;
  /** Throws `SecurityErrors.noActiveBlock` (NOT_FOUND) when the user is not blocked. */
  getActiveBlock(userId: number): Promise<UserSecurityBlock>;
  /** Throws `SecurityErrors.noActiveBlock` when there is nothing to lift. */
  unblockUser(userId: number, unblockedBy: number): Promise<void>;
  autoUnblock(userId: number): Promise<void>;
}

export type { SecurityRepository };
