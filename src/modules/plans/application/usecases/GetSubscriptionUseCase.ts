import { toSubscriptionOutput } from '@modules/plans/application/mappers/planMapper';
import type {
  SubscriptionOutput,
  UserSubscriptionInput,
} from '@modules/plans/application/usecases/DTOs/SubscriptionDTOs';
import type { PlanRepository } from '@modules/plans/domain/repositories/PlanRepository';
import type { SubscriptionRepository } from '@modules/plans/domain/repositories/SubscriptionRepository';
import type { UseCase } from '@shared/application/UseCase';

/** Returns the user's active subscription and its plan. */
class GetSubscriptionUseCase implements UseCase<UserSubscriptionInput, SubscriptionOutput> {
  constructor(
    private readonly subscriptions: SubscriptionRepository,
    private readonly plans: PlanRepository,
  ) {}

  async execute(input: UserSubscriptionInput): Promise<SubscriptionOutput> {
    const subscription = await this.subscriptions.getActiveByUserId(input.userId);
    const plan = await this.plans.getById(subscription.planId);
    return toSubscriptionOutput(subscription, plan);
  }
}

export { GetSubscriptionUseCase };
