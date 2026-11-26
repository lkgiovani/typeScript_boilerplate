import { toPlanOutput } from '@modules/plans/application/mappers/planMapper';
import type { PlanOutput } from '@modules/plans/application/usecases/DTOs/PlanDTOs';
import type { PlanRepository } from '@modules/plans/domain/repositories/PlanRepository';
import type { UseCase } from '@shared/application/UseCase';

/** Returns the active plans in catalog order. */
class ListPlansUseCase implements UseCase<void, PlanOutput[]> {
  constructor(private readonly plans: PlanRepository) {}

  async execute(): Promise<PlanOutput[]> {
    return (await this.plans.listActive()).map(toPlanOutput);
  }
}

export { ListPlansUseCase };
