import { describe, expect, test } from 'bun:test';
import {
  ActivityReporterAdapter,
  BlockCheckerAdapter,
} from '@modules/security/application/providers/SecurityContractAdapters';
import { CheckBlockUseCase } from '@modules/security/application/usecases/CheckBlockUseCase';
import type { RecordActivityInput } from '@modules/security/application/usecases/DTOs/SecurityDTOs';
import { RecordActivityUseCase } from '@modules/security/application/usecases/RecordActivityUseCase';
import { UnblockUserUseCase } from '@modules/security/application/usecases/UnblockUserUseCase';
import { ReportedActivityType, ReportedSeverity } from '@modules/security/contract/SecurityContract';
import { SecurityErrors } from '@modules/security/domain/errors';
import { Policy } from '@modules/security/domain/models/Policy';
import { ActivityType, Severity } from '@modules/security/domain/models/SuspiciousActivity';
import { UserSecurityBlock } from '@modules/security/domain/models/UserSecurityBlock';
import { fakeLogger } from '../../fakes';
import { FakeSecurityRepository } from './fakes';

const HOUR = 60 * 60 * 1000;

function recordActivity(repository: FakeSecurityRepository) {
  return new RecordActivityUseCase(repository, Policy.default(), fakeLogger());
}

function input(severity: Severity, userIsAdmin = false): RecordActivityInput {
  return {
    userId: 42,
    userIsAdmin,
    activityType: ActivityType.UnauthorizedAccess,
    severity,
    endpoint: '/api/test',
    ipAddress: null,
    userAgent: null,
  };
}

function activeBlock(blockedUntil: Date | null) {
  return UserSecurityBlock.create({
    userId: 42,
    reason: 'Auto-block',
    suspiciousActivityCount: 3,
    blockedAt: new Date(),
    blockedUntil,
  });
}

describe('RecordActivityUseCase', () => {
  test('a LOW activity is recorded and never blocks', async () => {
    const repository = new FakeSecurityRepository();

    await recordActivity(repository).execute(input(Severity.Low));

    expect(repository.activities).toHaveLength(1);
    expect(repository.blockCalls).toBe(0);
  });

  test('CRITICAL activities below the threshold do not block', async () => {
    const repository = new FakeSecurityRepository();
    repository.criticalCount = 2;

    await recordActivity(repository).execute(input(Severity.Critical));

    expect(repository.blockCalls).toBe(0);
  });

  test('reaching the threshold blocks the account for ~24h', async () => {
    const repository = new FakeSecurityRepository();
    repository.criticalCount = 3;

    await recordActivity(repository).execute(input(Severity.Critical));

    expect(repository.blockCalls).toBe(1);
    expect(repository.lastBlock?.suspiciousActivityCount).toBe(3);
    const remaining = (repository.lastBlock?.blockedUntil?.getTime() ?? 0) - Date.now();
    expect(remaining).toBeGreaterThan(23 * HOUR);
    expect(remaining).toBeLessThan(25 * HOUR);
  });

  test('administrators are exempt', async () => {
    const repository = new FakeSecurityRepository();
    repository.criticalCount = 5;

    await recordActivity(repository).execute(input(Severity.Critical, true));

    expect(repository.blockCalls).toBe(0);
  });

  test('an existing active block is kept', async () => {
    const repository = new FakeSecurityRepository();
    repository.criticalCount = 5;
    repository.activeBlock = activeBlock(new Date(Date.now() + HOUR));

    await recordActivity(repository).execute(input(Severity.Critical));

    expect(repository.blockCalls).toBe(0);
  });

  test('losing the race to a concurrent block is not an error', async () => {
    const repository = new FakeSecurityRepository();
    repository.criticalCount = 3;
    repository.blockUserError = SecurityErrors.alreadyBlocked();

    await recordActivity(repository).execute(input(Severity.Critical));

    expect(repository.blockCalls).toBe(1);
  });

  test('an unknown activity type is rejected before anything is stored', async () => {
    const repository = new FakeSecurityRepository();

    await expect(recordActivity(repository).execute({ ...input(Severity.Low), activityType: 'NOPE' })).rejects.toThrow(
      'invalid activity type "NOPE"',
    );
    expect(repository.activities).toHaveLength(0);
  });
});

describe('CheckBlockUseCase', () => {
  test('a user without an active block is not blocked', async () => {
    const output = await new CheckBlockUseCase(new FakeSecurityRepository(), fakeLogger()).execute({ userId: 42 });
    expect(output).toEqual({ blocked: false, reason: '', blockedUntil: null });
  });

  test('an active block is reported with its reason and end', async () => {
    const repository = new FakeSecurityRepository();
    const until = new Date(Date.now() + HOUR);
    repository.activeBlock = activeBlock(until);

    const output = await new CheckBlockUseCase(repository, fakeLogger()).execute({ userId: 42 });

    expect(output).toEqual({ blocked: true, reason: 'Auto-block', blockedUntil: until });
  });

  test('an expired block is lifted lazily', async () => {
    const repository = new FakeSecurityRepository();
    repository.activeBlock = activeBlock(new Date(Date.now() - 1000));

    const output = await new CheckBlockUseCase(repository, fakeLogger()).execute({ userId: 42 });

    expect(output.blocked).toBe(false);
    expect(repository.autoUnblocked).toBe(1);
  });
});

describe('UnblockUserUseCase and the contract adapters', () => {
  test('unblock lifts the block on behalf of the admin; nothing to lift is NOT_FOUND', async () => {
    const repository = new FakeSecurityRepository();
    repository.activeBlock = activeBlock(null);
    const unblock = new UnblockUserUseCase(repository, fakeLogger());

    await unblock.execute({ userId: 42, unblockedBy: 1 });
    expect(repository.unblocked).toEqual([{ userId: 42, unblockedBy: 1 }]);

    await expect(unblock.execute({ userId: 42, unblockedBy: 1 })).rejects.toThrow('No active block found for user');
  });

  test('BlockChecker and ActivityReporter delegate to the use cases', async () => {
    const repository = new FakeSecurityRepository();
    repository.criticalCount = 3;
    const reporter = new ActivityReporterAdapter(recordActivity(repository));
    const checker = new BlockCheckerAdapter(new CheckBlockUseCase(repository, fakeLogger()));

    await reporter.report({
      userId: 42,
      userIsAdmin: false,
      type: ReportedActivityType.UnauthorizedAccess,
      severity: ReportedSeverity.Critical,
      endpoint: 'auth.refresh_token',
      ipAddress: '127.0.0.1',
      userAgent: null,
    });
    repository.activeBlock = repository.lastBlock;

    expect(repository.activities[0]).toMatchObject({ activityType: 'UNAUTHORIZED_ACCESS', ipAddress: '127.0.0.1' });
    expect(await checker.isBlocked(42)).toMatchObject({ blocked: true });
  });
});
