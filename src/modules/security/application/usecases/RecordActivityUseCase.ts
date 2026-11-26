import type { RecordActivityInput } from '@modules/security/application/usecases/DTOs/SecurityDTOs';
import { AlreadyBlockedException } from '@modules/security/domain/errors';
import type { Policy } from '@modules/security/domain/models/Policy';
import { Severity, SuspiciousActivity } from '@modules/security/domain/models/SuspiciousActivity';
import type { SecurityRepository } from '@modules/security/domain/repositories/SecurityRepository';
import type { UseCase } from '@shared/application/UseCase';
import { isNotFound } from '@shared/domain/exceptions/guards';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';

/** Persists a suspicious activity and blocks the user when the security policy says so. */
class RecordActivityUseCase implements UseCase<RecordActivityInput, void> {
  constructor(
    private readonly repository: SecurityRepository,
    private readonly policy: Policy,
    private readonly logger: LoggerProvider,
  ) {}

  async execute(input: RecordActivityInput): Promise<void> {
    const now = new Date();

    const activity = SuspiciousActivity.record(
      {
        userId: input.userId,
        activityType: input.activityType,
        severity: input.severity,
        endpoint: input.endpoint,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        details: input.details,
      },
      now,
    );
    await this.repository.createSuspiciousActivity(activity);

    if (!activity.countsTowardsAutoBlock()) return;

    const count = await this.repository.countByUserAndSeverity(
      input.userId,
      Severity.Critical,
      this.policy.windowStart(now),
    );
    if (!this.policy.shouldBlock(count, input.userIsAdmin)) return;

    if (await this.isAlreadyBlocked(input.userId)) return;

    const block = this.policy.newAutoBlock(input.userId, count, now);
    try {
      await this.repository.blockUser(block);
    } catch (error) {
      if (error instanceof AlreadyBlockedException) return; // a concurrent request blocked first
      throw error;
    }

    this.logger.warn('user auto-blocked', { userId: input.userId, count, until: block.blockedUntil });
  }

  private async isAlreadyBlocked(userId: number): Promise<boolean> {
    try {
      await this.repository.getActiveBlock(userId);
      return true;
    } catch (error) {
      if (isNotFound(error)) return false;
      throw error;
    }
  }
}

export { RecordActivityUseCase };
