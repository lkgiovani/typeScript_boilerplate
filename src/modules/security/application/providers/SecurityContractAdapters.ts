import type {
  CheckBlockInput,
  CheckBlockOutput,
  RecordActivityInput,
} from '@modules/security/application/usecases/DTOs/SecurityDTOs';
import type {
  Activity,
  ActivityReporter,
  BlockChecker,
  BlockStatus,
} from '@modules/security/contract/SecurityContract';
import type { UseCase } from '@shared/application/UseCase';

// The module's public contract implemented on top of its (instrumented) use cases, like Go's securityprovider.

/** Exposes CheckBlock as the `BlockChecker` contract. */
class BlockCheckerAdapter implements BlockChecker {
  constructor(private readonly checkBlock: UseCase<CheckBlockInput, CheckBlockOutput>) {}

  async isBlocked(userId: number): Promise<BlockStatus> {
    const { blocked, reason, blockedUntil } = await this.checkBlock.execute({ userId });
    return { blocked, reason, blockedUntil };
  }
}

/** Exposes RecordActivity as the `ActivityReporter` contract. */
class ActivityReporterAdapter implements ActivityReporter {
  constructor(private readonly recordActivity: UseCase<RecordActivityInput, void>) {}

  report(activity: Activity): Promise<void> {
    return this.recordActivity.execute({
      userId: activity.userId,
      userIsAdmin: activity.userIsAdmin,
      activityType: activity.type,
      severity: activity.severity,
      endpoint: activity.endpoint,
      ipAddress: activity.ipAddress,
      userAgent: activity.userAgent,
      details: activity.details,
    });
  }
}

export { ActivityReporterAdapter, BlockCheckerAdapter };
