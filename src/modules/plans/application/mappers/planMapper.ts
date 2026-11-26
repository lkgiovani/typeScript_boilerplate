import type { PlanOutput } from '@modules/plans/application/usecases/DTOs/PlanDTOs';
import type { SubscriptionOutput } from '@modules/plans/application/usecases/DTOs/SubscriptionDTOs';
import type { Plan } from '@modules/plans/domain/models/Plan';
import type { Subscription } from '@modules/plans/domain/models/Subscription';

function toPlanOutput(plan: Plan): PlanOutput {
  return { ...plan.snapshot() };
}

function toSubscriptionOutput(subscription: Subscription, plan?: Plan): SubscriptionOutput {
  const { checkoutSessionId: _session, ...state } = subscription.snapshot();
  return { ...state, plan: plan ? toPlanOutput(plan) : undefined };
}

export { toPlanOutput, toSubscriptionOutput };
