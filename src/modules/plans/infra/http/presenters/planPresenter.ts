import type { PlanOutput } from '@modules/plans/application/usecases/DTOs/PlanDTOs';
import type {
  CreateBillingPortalOutput,
  GetSubscriptionStatusOutput,
  RefundPaymentOutput,
  SubscribeOutput,
  SubscriptionOutput,
} from '@modules/plans/application/usecases/DTOs/SubscriptionDTOs';
import type {
  CheckoutResponse,
  PlanResponse,
  PortalResponse,
  RefundResponse,
  SubscriptionResponse,
  SubscriptionStatusResponse,
} from '@modules/plans/infra/http/schemas/planSchemas';

// The explicit return types tie the use case output to the HTTP schema: if one drifts, tsc fails.
// Nullable fields are omitted (Go's `omitempty`).

const iso = (date: Date | null): string | undefined => date?.toISOString();

function presentPlan(plan: PlanOutput): PlanResponse {
  return {
    id: plan.id,
    name: plan.name,
    slug: plan.slug,
    description: plan.description ?? undefined,
    price_cents: plan.priceCents,
    currency: plan.currency,
    billing_interval: plan.billingInterval,
    features: plan.features,
    active: plan.active,
    sort_order: plan.sortOrder,
    gateway_price_id: plan.gatewayPriceId ?? undefined,
    gateway_name: plan.gatewayName,
    created_at: plan.createdAt.toISOString(),
    updated_at: iso(plan.updatedAt),
  };
}

function presentSubscription(subscription: SubscriptionOutput): SubscriptionResponse {
  return {
    id: subscription.id,
    user_id: subscription.userId,
    plan_id: subscription.planId,
    status: subscription.status,
    gateway_subscription_id: subscription.gatewaySubscriptionId ?? undefined,
    gateway_customer_id: subscription.gatewayCustomerId ?? undefined,
    gateway_name: subscription.gatewayName,
    current_period_start: iso(subscription.currentPeriodStart),
    current_period_end: iso(subscription.currentPeriodEnd),
    cancel_at_period_end: subscription.cancelAtPeriodEnd,
    canceled_at: iso(subscription.canceledAt),
    trial_end: iso(subscription.trialEnd),
    created_at: subscription.createdAt.toISOString(),
    updated_at: iso(subscription.updatedAt),
    plan: subscription.plan ? presentPlan(subscription.plan) : undefined,
  };
}

function presentCheckout(session: SubscribeOutput): CheckoutResponse {
  return { session_id: session.sessionId, session_url: session.sessionUrl };
}

function presentSubscriptionStatus(status: GetSubscriptionStatusOutput): SubscriptionStatusResponse {
  return {
    status: status.status,
    current_period_start: iso(status.currentPeriodStart),
    current_period_end: iso(status.currentPeriodEnd),
    cancel_at_period_end: status.cancelAtPeriodEnd,
  };
}

function presentRefund(refund: RefundPaymentOutput): RefundResponse {
  return { refund_id: refund.refundId, status: refund.status };
}

function presentPortal(portal: CreateBillingPortalOutput): PortalResponse {
  return { url: portal.url };
}

export { presentCheckout, presentPlan, presentPortal, presentRefund, presentSubscription, presentSubscriptionStatus };
