import { describe, expect, test } from 'bun:test';
import { SecurityErrors } from '@modules/security/domain/errors';
import { Policy } from '@modules/security/domain/models/Policy';
import { ActivityType, Severity, SuspiciousActivity } from '@modules/security/domain/models/SuspiciousActivity';
import { UserSecurityBlock } from '@modules/security/domain/models/UserSecurityBlock';
import { ExceptionCode } from '@shared/domain/enums/ExceptionCode';

const now = new Date('2026-01-01T12:00:00Z');
const HOUR = 60 * 60 * 1000;

function activity(severity: string, activityType: string = ActivityType.UnauthorizedAccess) {
  return SuspiciousActivity.record(
    { userId: 42, activityType, severity, endpoint: '/api/test', ipAddress: null, userAgent: null },
    now,
  );
}

describe('SuspiciousActivity', () => {
  test('record validates the activity type and the severity', () => {
    expect(() => activity(Severity.Low, 'SOMETHING')).toThrow('invalid activity type "SOMETHING"');
    expect(() => activity('EXTREME')).toThrow(expect.objectContaining({ code: ExceptionCode.InvalidArgument }));
  });

  test('record starts with one request and only CRITICAL counts towards an auto-block', () => {
    const critical = activity(Severity.Critical);

    expect(critical).toMatchObject({ id: 0, requestCount: 1, createdAt: now, details: null });
    expect(critical.countsTowardsAutoBlock()).toBe(true);
    expect(activity(Severity.High).countsTowardsAutoBlock()).toBe(false);
  });
});

describe('Policy', () => {
  const policy = Policy.default();

  test('3 CRITICAL activities in the last hour block a regular user, never an admin', () => {
    expect(policy.windowStart(now)).toEqual(new Date(now.getTime() - HOUR));
    expect(policy.shouldBlock(2, false)).toBe(false);
    expect(policy.shouldBlock(3, false)).toBe(true);
    expect(policy.shouldBlock(50, true)).toBe(false);
  });

  test('the auto-block lasts 24h and records the count', () => {
    const block = policy.newAutoBlock(42, 3, now);

    expect(block).toMatchObject({
      userId: 42,
      suspiciousActivityCount: 3,
      blockedAt: now,
      blockedUntil: new Date(now.getTime() + 24 * HOUR),
      reason: 'Auto-block: 3 CRITICAL activities in 1h0m0s',
    });
  });
});

describe('UserSecurityBlock', () => {
  test('a temporary block expires; a permanent one never does', () => {
    const temporary = UserSecurityBlock.create({
      userId: 1,
      reason: 'r',
      suspiciousActivityCount: 3,
      blockedAt: now,
      blockedUntil: new Date(now.getTime() + HOUR),
    });
    const permanent = UserSecurityBlock.create({
      userId: 1,
      reason: 'r',
      suspiciousActivityCount: 3,
      blockedAt: now,
      blockedUntil: null,
    });

    expect(temporary.expired(now)).toBe(false);
    expect(temporary.expired(new Date(now.getTime() + 2 * HOUR))).toBe(true);
    expect(permanent.expired(new Date(now.getTime() + 1000 * HOUR))).toBe(false);
  });

  test('no active block is NOT_FOUND', () => {
    expect(SecurityErrors.noActiveBlock().code).toBe(ExceptionCode.NotFound);
  });
});
