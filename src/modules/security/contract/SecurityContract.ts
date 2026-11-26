/**
 * Public API of the security module. Other modules import only this folder.
 * The enums are duplicated in the domain on purpose: the contract must not leak domain types.
 */

/** Whether a user is currently under a security block. */
interface BlockStatus {
  blocked: boolean;
  reason: string;
  /** null = permanent, or not blocked. */
  blockedUntil: Date | null;
}

interface BlockChecker {
  isBlocked(userId: number): Promise<BlockStatus>;
}

enum ReportedActivityType {
  RateLimitExceeded = 'RATE_LIMIT_EXCEEDED',
  MassCreation = 'MASS_CREATION',
  PatternAbuse = 'PATTERN_ABUSE',
  InvalidData = 'INVALID_DATA_ATTEMPTS',
  UnauthorizedAccess = 'UNAUTHORIZED_ACCESS',
  SuspiciousPattern = 'SUSPICIOUS_PATTERN',
  AutomatedBehavior = 'AUTOMATED_BEHAVIOR',
}

enum ReportedSeverity {
  Low = 'LOW',
  Medium = 'MEDIUM',
  High = 'HIGH',
  Critical = 'CRITICAL',
}

/** A suspicious event observed by another module. */
interface Activity {
  userId: number;
  userIsAdmin: boolean;
  type: ReportedActivityType;
  severity: ReportedSeverity;
  endpoint: string;
  ipAddress: string | null;
  userAgent: string | null;
  details?: unknown;
}

/** Records suspicious activity; repeated critical activity blocks the account according to the security policy. */
interface ActivityReporter {
  report(activity: Activity): Promise<void>;
}

export {
  type Activity,
  type ActivityReporter,
  type BlockChecker,
  type BlockStatus,
  ReportedActivityType,
  ReportedSeverity,
};
