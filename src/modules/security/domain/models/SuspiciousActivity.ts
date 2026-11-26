import { SecurityErrors } from '../errors';

enum ActivityType {
  RateLimitExceeded = 'RATE_LIMIT_EXCEEDED',
  MassCreation = 'MASS_CREATION',
  PatternAbuse = 'PATTERN_ABUSE',
  InvalidData = 'INVALID_DATA_ATTEMPTS',
  UnauthorizedAccess = 'UNAUTHORIZED_ACCESS',
  SuspiciousPattern = 'SUSPICIOUS_PATTERN',
  AutomatedBehavior = 'AUTOMATED_BEHAVIOR',
}

enum Severity {
  Low = 'LOW',
  Medium = 'MEDIUM',
  High = 'HIGH',
  Critical = 'CRITICAL',
}

const ACTIVITY_TYPES: ReadonlySet<string> = new Set(Object.values(ActivityType));
const SEVERITIES: ReadonlySet<string> = new Set(Object.values(Severity));

function isActivityType(value: string): value is ActivityType {
  return ACTIVITY_TYPES.has(value);
}

function isSeverity(value: string): value is Severity {
  return SEVERITIES.has(value);
}

/** The data needed to record an activity. */
interface ActivityParams {
  userId: number;
  activityType: string;
  severity: string;
  endpoint: string;
  ipAddress: string | null;
  userAgent: string | null;
  details?: unknown;
}

interface SuspiciousActivityState {
  id: number;
  userId: number;
  activityType: ActivityType;
  endpoint: string;
  ipAddress: string | null;
  userAgent: string | null;
  requestCount: number;
  details: unknown;
  severity: Severity;
  createdAt: Date;
}

/** An immutable record of suspicious user behavior. Only `id` is filled in by the repository. */
class SuspiciousActivity {
  id: number;
  readonly userId: number;
  readonly activityType: ActivityType;
  readonly endpoint: string;
  readonly ipAddress: string | null;
  readonly userAgent: string | null;
  readonly requestCount: number;
  readonly details: unknown;
  readonly severity: Severity;
  readonly createdAt: Date;

  private constructor(state: SuspiciousActivityState) {
    this.id = state.id;
    this.userId = state.userId;
    this.activityType = state.activityType;
    this.endpoint = state.endpoint;
    this.ipAddress = state.ipAddress;
    this.userAgent = state.userAgent;
    this.requestCount = state.requestCount;
    this.details = state.details;
    this.severity = state.severity;
    this.createdAt = state.createdAt;
  }

  /** Validates and builds an activity record. */
  static record(params: ActivityParams, now: Date): SuspiciousActivity {
    if (!isActivityType(params.activityType)) throw SecurityErrors.invalidActivityType(params.activityType);
    if (!isSeverity(params.severity)) throw SecurityErrors.invalidSeverity(params.severity);

    return new SuspiciousActivity({
      id: 0,
      userId: params.userId,
      activityType: params.activityType,
      endpoint: params.endpoint,
      ipAddress: params.ipAddress,
      userAgent: params.userAgent,
      requestCount: 1,
      details: params.details ?? null,
      severity: params.severity,
      createdAt: now,
    });
  }

  /** Rebuilds an activity from storage. For repositories only. */
  static restore(state: SuspiciousActivityState): SuspiciousActivity {
    return new SuspiciousActivity(state);
  }

  /** Whether this activity can trigger an automatic block. */
  countsTowardsAutoBlock(): boolean {
    return this.severity === Severity.Critical;
  }
}

export {
  type ActivityParams,
  ActivityType,
  isActivityType,
  isSeverity,
  Severity,
  SuspiciousActivity,
  type SuspiciousActivityState,
};
