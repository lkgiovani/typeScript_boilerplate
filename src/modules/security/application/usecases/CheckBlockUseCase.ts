import type { CheckBlockInput, CheckBlockOutput } from '@modules/security/application/usecases/DTOs/SecurityDTOs';
import type { UserSecurityBlock } from '@modules/security/domain/models/UserSecurityBlock';
import type { SecurityRepository } from '@modules/security/domain/repositories/SecurityRepository';
import type { UseCase } from '@shared/application/UseCase';
import { isNotFound } from '@shared/domain/exceptions/guards';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';

const NOT_BLOCKED: CheckBlockOutput = { blocked: false, reason: '', blockedUntil: null };

/** Looks up the active block of a user and lazily lifts it once it has expired. */
class CheckBlockUseCase implements UseCase<CheckBlockInput, CheckBlockOutput> {
  constructor(
    private readonly repository: SecurityRepository,
    private readonly logger: LoggerProvider,
  ) {}

  async execute(input: CheckBlockInput): Promise<CheckBlockOutput> {
    let active: UserSecurityBlock;
    try {
      active = await this.repository.getActiveBlock(input.userId);
    } catch (error) {
      if (isNotFound(error)) return { ...NOT_BLOCKED };
      throw error;
    }

    if (active.expired(new Date())) {
      try {
        await this.repository.autoUnblock(input.userId);
      } catch (error) {
        this.logger.warn('failed to lift expired block', { userId: input.userId, err: error });
      }
      return { ...NOT_BLOCKED };
    }

    return { blocked: true, reason: active.reason, blockedUntil: active.blockedUntil };
  }
}

export { CheckBlockUseCase };
