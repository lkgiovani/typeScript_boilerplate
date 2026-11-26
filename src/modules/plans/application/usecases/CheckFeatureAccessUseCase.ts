import type {
  CheckFeatureAccessInput,
  CheckFeatureAccessOutput,
} from '@modules/plans/application/usecases/DTOs/SubscriptionDTOs';
import { PlansErrors } from '@modules/plans/domain/errors';
import type { Plan } from '@modules/plans/domain/models/Plan';
import type { Subscription } from '@modules/plans/domain/models/Subscription';
import type { PlanRepository } from '@modules/plans/domain/repositories/PlanRepository';
import type { SubscriptionRepository } from '@modules/plans/domain/repositories/SubscriptionRepository';
import type { UseCase } from '@shared/application/UseCase';
import { isNotFound } from '@shared/domain/exceptions/guards';

/** Plan-based feature gating: the user needs an active subscription whose plan includes the feature. */
class CheckFeatureAccessUseCase implements UseCase<CheckFeatureAccessInput, CheckFeatureAccessOutput> {
  constructor(
    private readonly subscriptions: SubscriptionRepository,
    private readonly plans: PlanRepository,
  ) {}

  async execute(input: CheckFeatureAccessInput): Promise<CheckFeatureAccessOutput> {
    let subscription: Subscription;
    try {
      subscription = await this.subscriptions.getActiveByUserId(input.userId);
    } catch (error) {
      if (isNotFound(error)) throw PlansErrors.activeSubscriptionRequired();
      throw error;
    }

    let plan: Plan;
    try {
      plan = await this.plans.getById(subscription.planId);
    } catch (error) {
      throw PlansErrors.failedToLoadPlan().withCause(error);
    }

    if (!plan.hasFeature(input.feature)) throw PlansErrors.featureNotInPlan(input.feature);
    return { subscriptionId: subscription.id, planSlug: plan.slug };
  }
}

export { CheckFeatureAccessUseCase };
