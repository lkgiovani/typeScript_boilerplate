import type { DeletePlanInput } from '@modules/plans/application/usecases/DTOs/PlanDTOs';
import type { PlanRepository } from '@modules/plans/domain/repositories/PlanRepository';
import type { UseCase } from '@shared/application/UseCase';

/** Takes a plan off the catalog (soft delete). */
class DeletePlanUseCase implements UseCase<DeletePlanInput, void> {
  constructor(private readonly plans: PlanRepository) {}

  async execute(input: DeletePlanInput): Promise<void> {
    const plan = await this.plans.getById(input.planId);
    plan.deactivate();
    await this.plans.save(plan);
  }
}

export { DeletePlanUseCase };
