import { SecurityErrors } from '@modules/security/domain/errors';
import type { Severity, SuspiciousActivity } from '@modules/security/domain/models/SuspiciousActivity';
import { UserSecurityBlock } from '@modules/security/domain/models/UserSecurityBlock';
import type { SecurityRepository } from '@modules/security/domain/repositories/SecurityRepository';
import { BaseException } from '@shared/domain/exceptions/BaseException';
import { InternalException } from '@shared/domain/exceptions/InternalException';
import { trace } from '@shared/infra/decorators/trace';
import { isUniqueViolation } from '@shared/infra/persistence/errors';
import { currentManager } from '@shared/infra/persistence/transaction';
import { type DataSource, IsNull, MoreThanOrEqual, type QueryDeepPartialEntity, type Repository } from 'typeorm';
import {
  SuspiciousActivityEntity,
  type SuspiciousActivityRow,
  UserSecurityBlockEntity,
  type UserSecurityBlockRow,
} from './SecurityEntities';

/** The partial unique index that allows a single active block per user (migrations/V3). */
const ACTIVE_BLOCK_INDEX = 'idx_unique_active_block';

function blockToDomain(row: UserSecurityBlockRow): UserSecurityBlock {
  return UserSecurityBlock.restore({ ...row });
}

/** Two tables, so it talks to the transaction-aware manager directly instead of extending TypeORMRepository. */
class TypeORMSecurityRepository implements SecurityRepository {
  constructor(private readonly dataSource: DataSource) {}

  private get activities(): Repository<SuspiciousActivityRow> {
    return currentManager(this.dataSource).getRepository(SuspiciousActivityEntity);
  }

  private get blocks(): Repository<UserSecurityBlockRow> {
    return currentManager(this.dataSource).getRepository(UserSecurityBlockEntity);
  }

  /** Domain exceptions pass through; driver errors become reportable internal errors. */
  private async run<T>(operation: string, work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (error instanceof BaseException) throw error;
      throw new InternalException(`security_repository.${operation} failed`).withCause(error);
    }
  }

  @trace('security.SecurityRepository.createSuspiciousActivity')
  createSuspiciousActivity(activity: SuspiciousActivity): Promise<void> {
    return this.run('createSuspiciousActivity', async () => {
      const row: Omit<SuspiciousActivityRow, 'id'> = {
        userId: activity.userId,
        activityType: activity.activityType,
        endpoint: activity.endpoint,
        ipAddress: activity.ipAddress,
        userAgent: activity.userAgent,
        requestCount: activity.requestCount,
        details: activity.details,
        severity: activity.severity,
        createdAt: activity.createdAt,
      };
      // QueryDeepPartialEntity rejects `unknown` (JSONB) columns; the row holds plain values.
      const result = await this.activities.insert(row as QueryDeepPartialEntity<SuspiciousActivityRow>);
      activity.id = Number(result.identifiers[0]?.id);
    });
  }

  @trace('security.SecurityRepository.countByUserAndSeverity')
  countByUserAndSeverity(userId: number, severity: Severity, since: Date): Promise<number> {
    return this.run('countByUserAndSeverity', () =>
      this.activities.count({ where: { userId, severity, createdAt: MoreThanOrEqual(since) } }),
    );
  }

  @trace('security.SecurityRepository.blockUser')
  blockUser(block: UserSecurityBlock): Promise<void> {
    return this.run('blockUser', async () => {
      try {
        const result = await this.blocks.insert({
          userId: block.userId,
          reason: block.reason,
          suspiciousActivityCount: block.suspiciousActivityCount,
          blockedAt: block.blockedAt,
          blockedUntil: block.blockedUntil,
          unblockedAt: block.unblockedAt,
          unblockedBy: block.unblockedBy,
          notes: block.notes,
        });
        block.id = Number(result.identifiers[0]?.id);
      } catch (error) {
        if (isUniqueViolation(error, ACTIVE_BLOCK_INDEX)) throw SecurityErrors.alreadyBlocked();
        throw error;
      }
    });
  }

  @trace('security.SecurityRepository.getActiveBlock')
  getActiveBlock(userId: number): Promise<UserSecurityBlock> {
    return this.run('getActiveBlock', async () => {
      const row = await this.blocks.findOneBy({ userId, unblockedAt: IsNull() });
      if (!row) throw SecurityErrors.noActiveBlock();
      return blockToDomain(row);
    });
  }

  @trace('security.SecurityRepository.autoUnblock')
  autoUnblock(userId: number): Promise<void> {
    return this.run('autoUnblock', async () => {
      await this.liftActiveBlock(userId, null);
    });
  }

  @trace('security.SecurityRepository.unblockUser')
  unblockUser(userId: number, unblockedBy: number): Promise<void> {
    return this.run('unblockUser', async () => {
      if ((await this.liftActiveBlock(userId, unblockedBy)) === 0) throw SecurityErrors.noActiveBlock();
    });
  }

  private async liftActiveBlock(userId: number, unblockedBy: number | null): Promise<number> {
    const result = await this.blocks
      .createQueryBuilder()
      .update()
      .set({ unblockedAt: new Date(), unblockedBy })
      .where('user_id = :userId AND unblocked_at IS NULL', { userId })
      .execute();
    return result.affected ?? 0;
  }
}

export { TypeORMSecurityRepository };
