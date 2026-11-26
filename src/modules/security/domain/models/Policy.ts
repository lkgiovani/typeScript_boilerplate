import { UserSecurityBlock } from './UserSecurityBlock';

const HOUR_MS = 60 * 60 * 1000;

/** Formats a duration like Go's time.Duration.String() ("1h0m0s"), used in the block reason. */
function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return `${hours}h${minutes}m${seconds}s`;
  if (minutes > 0) return `${minutes}m${seconds}s`;
  return `${seconds}s`;
}

interface PolicyRules {
  /** How far back activities count. */
  windowMs: number;
  criticalThreshold: number;
  highThreshold: number;
  blockDurationMs: number;
}

/** The rule that turns repeated critical activities into a block. */
class Policy {
  constructor(readonly rules: PolicyRules) {}

  /** 3 CRITICAL activities within 1h block the account for 24h. */
  static default(): Policy {
    return new Policy({ windowMs: HOUR_MS, criticalThreshold: 3, highThreshold: 10, blockDurationMs: 24 * HOUR_MS });
  }

  /** The instant from which activities count. */
  windowStart(now: Date): Date {
    return new Date(now.getTime() - this.rules.windowMs);
  }

  /** Whether `criticalCount` activities inside the window warrant an automatic block. Administrators are never auto-blocked. */
  shouldBlock(criticalCount: number, userIsAdmin: boolean): boolean {
    return !userIsAdmin && criticalCount >= this.rules.criticalThreshold;
  }

  /** The block the policy prescribes. */
  newAutoBlock(userId: number, criticalCount: number, now: Date): UserSecurityBlock {
    return UserSecurityBlock.create({
      userId,
      reason: `Auto-block: ${criticalCount} CRITICAL activities in ${formatDuration(this.rules.windowMs)}`,
      suspiciousActivityCount: criticalCount,
      blockedAt: now,
      blockedUntil: new Date(now.getTime() + this.rules.blockDurationMs),
    });
  }
}

export { Policy, type PolicyRules };
