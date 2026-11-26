import { toPlanOutput } from '@modules/plans/application/mappers/planMapper';
import type { PlanOutput, UpdatePlanInput } from '@modules/plans/application/usecases/DTOs/PlanDTOs';
import type { PlanRepository } from '@modules/plans/domain/repositories/PlanRepository';
import type { UseCase } from '@shared/application/UseCase';

/** Changes a plan under the same rules as its creation. */
class UpdatePlanUseCase implements UseCase<UpdatePlanInput, PlanOutput> {
  constructor(private readonly plans: PlanRepository) {}

  async execute(input: UpdatePlanInput): Promise<PlanOutput> {
    const plan = await this.plans.getById(input.planId);
    plan.apply(input.changes);
    return toPlanOutput(await this.plans.save(plan));
  }
}

export { UpdatePlanUseCase };
