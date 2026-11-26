import { SecurityErrors } from '@modules/security/domain/errors';
import type { Severity, SuspiciousActivity } from '@modules/security/domain/models/SuspiciousActivity';
import type { UserSecurityBlock } from '@modules/security/domain/models/UserSecurityBlock';
import type { SecurityRepository } from '@modules/security/domain/repositories/SecurityRepository';

/** Scriptable SecurityRepository (same idea as the Go mockSecurityRepo). */
class FakeSecurityRepository implements SecurityRepository {
  activities: SuspiciousActivity[] = [];
  criticalCount = 0;
  activeBlock: UserSecurityBlock | null = null;
  blockCalls = 0;
  lastBlock: UserSecurityBlock | null = null;
  blockUserError: Error | null = null;
  autoUnblocked = 0;
  unblocked: Array<{ userId: number; unblockedBy: number }> = [];

  async createSuspiciousActivity(activity: SuspiciousActivity): Promise<void> {
    activity.id = this.activities.length + 1;
    this.activities.push(activity);
  }

  async countByUserAndSeverity(_userId: number, _severity: Severity, _since: Date): Promise<number> {
    return this.criticalCount;
  }

  async blockUser(block: UserSecurityBlock): Promise<void> {
    this.blockCalls++;
    if (this.blockUserError) throw this.blockUserError;
    this.lastBlock = block;
  }

  async getActiveBlock(_userId: number): Promise<UserSecurityBlock> {
    if (!this.activeBlock) throw SecurityErrors.noActiveBlock();
    return this.activeBlock;
  }

  async unblockUser(userId: number, unblockedBy: number): Promise<void> {
    if (!this.activeBlock) throw SecurityErrors.noActiveBlock();
    this.unblocked.push({ userId, unblockedBy });
    this.activeBlock = null;
  }

  async autoUnblock(_userId: number): Promise<void> {
    this.autoUnblocked++;
    this.activeBlock = null;
  }
}

export { FakeSecurityRepository };
