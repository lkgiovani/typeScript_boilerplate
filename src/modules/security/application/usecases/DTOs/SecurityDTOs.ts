/** The fields needed to record a suspicious activity. */
interface RecordActivityInput {
  userId: number;
  userIsAdmin: boolean;
  activityType: string;
  severity: string;
  endpoint: string;
  ipAddress: string | null;
  userAgent: string | null;
  details?: unknown;
}

interface CheckBlockInput {
  userId: number;
}

/** The current block state of a user. */
interface CheckBlockOutput {
  blocked: boolean;
  reason: string;
  blockedUntil: Date | null;
}

interface UnblockUserInput {
  userId: number;
  unblockedBy: number;
}

export type { CheckBlockInput, CheckBlockOutput, RecordActivityInput, UnblockUserInput };
