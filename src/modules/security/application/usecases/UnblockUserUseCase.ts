import type { UnblockUserInput } from '@modules/security/application/usecases/DTOs/SecurityDTOs';
import type { SecurityRepository } from '@modules/security/domain/repositories/SecurityRepository';
import type { UseCase } from '@shared/application/UseCase';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';

/** Lifts a block on behalf of an administrator. */
class UnblockUserUseCase implements UseCase<UnblockUserInput, void> {
  constructor(
    private readonly repository: SecurityRepository,
    private readonly logger: LoggerProvider,
  ) {}

  async execute(input: UnblockUserInput): Promise<void> {
    await this.repository.unblockUser(input.userId, input.unblockedBy);
    this.logger.warn('user unblocked', { userId: input.userId, unblockedBy: input.unblockedBy });
  }
}

export { UnblockUserUseCase };
