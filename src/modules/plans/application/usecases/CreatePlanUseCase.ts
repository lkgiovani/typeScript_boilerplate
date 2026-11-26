import { toPlanOutput } from '@modules/plans/application/mappers/planMapper';
import type { CreatePlanInput, PlanOutput } from '@modules/plans/application/usecases/DTOs/PlanDTOs';
import { Plan } from '@modules/plans/domain/models/Plan';
import type { PaymentGateway } from '@modules/plans/domain/providers/PaymentGateway';
import type { PlanRepository } from '@modules/plans/domain/repositories/PlanRepository';
import type { UseCase } from '@shared/application/UseCase';

/** Adds a plan to the catalog. Its gateway price belongs to the active gateway. */
class CreatePlanUseCase implements UseCase<CreatePlanInput, PlanOutput> {
  constructor(
    private readonly plans: PlanRepository,
    private readonly gateway: PaymentGateway,
  ) {}

  async execute(input: CreatePlanInput): Promise<PlanOutput> {
    const plan = Plan.create({ ...input, gatewayName: this.gateway.name });
    return toPlanOutput(await this.plans.add(plan));
  }
}

export { CreatePlanUseCase };
