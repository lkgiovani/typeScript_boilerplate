import { toPlanOutput } from '@modules/plans/application/mappers/planMapper';
import type { GetPlanInput, PlanOutput } from '@modules/plans/application/usecases/DTOs/PlanDTOs';
import type { PlanRepository } from '@modules/plans/domain/repositories/PlanRepository';
import type { UseCase } from '@shared/application/UseCase';

/** Returns one plan by slug. */
class GetPlanUseCase implements UseCase<GetPlanInput, PlanOutput> {
  constructor(private readonly plans: PlanRepository) {}

  async execute(input: GetPlanInput): Promise<PlanOutput> {
    return toPlanOutput(await this.plans.getBySlug(input.slug));
  }
}

export { GetPlanUseCase };
