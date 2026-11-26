import { z } from 'zod';

// Wire format (snake_case) matches the Go boilerplate (planshttp/dto.go).

const planIdParams = z.object({ id: z.coerce.number().int().positive() });
const planSlugParams = z.object({ slug: z.string() });
const subscriptionIdParams = z.object({ id: z.coerce.number().int().positive() });
const gatewayParams = z.object({ gateway: z.string() });

// Required fields default to '' so a missing one gets the same 400 (and message) as an empty one, as in Go
// and in the users/auth modules. `features` stays unknown: the domain decides whether it is a JSON object.
const field = () => z.string().default('');

const createPlanBody = z.object({
  name: field(),
  slug: field(),
  description: z.string().optional(),
  price_cents: z.number().int().optional(),
  currency: z.string().optional(),
  billing_interval: field(),
  features: z.unknown().optional(),
  sort_order: z.number().int().optional(),
  gateway_price_id: z.string().optional(),
});

const updatePlanBody = z.object({
  name: z.string().optional(),
  description: z.string().optional(),
  price_cents: z.number().int().optional(),
  currency: z.string().optional(),
  billing_interval: z.string().optional(),
  features: z.unknown().optional(),
  active: z.boolean().optional(),
  sort_order: z.number().int().optional(),
  gateway_price_id: z.string().optional(),
});

const subscribeBody = z.object({
  plan_slug: field(),
  success_url: field(),
  cancel_url: field(),
});

const updatePaymentMethodBody = z.object({ payment_method_id: field() });

const refundPaymentBody = z.object({
  charge_id: field(),
  amount_cents: z.number().int().positive().optional(),
  reason: z.string().optional(),
});

const createBillingPortalBody = z.object({ return_url: field() });

const planResponse = z.object({
  id: z.number(),
  name: z.string(),
  slug: z.string(),
  description: z.string().optional(),
  price_cents: z.number(),
  currency: z.string(),
  billing_interval: z.string(),
  features: z.record(z.string(), z.unknown()),
  active: z.boolean(),
  sort_order: z.number(),
  gateway_price_id: z.string().optional(),
  gateway_name: z.string(),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime().optional(),
});

const subscriptionResponse = z.object({
  id: z.number(),
  user_id: z.number(),
  plan_id: z.number(),
  status: z.string(),
  gateway_subscription_id: z.string().optional(),
  gateway_customer_id: z.string().optional(),
  gateway_name: z.string(),
  current_period_start: z.iso.datetime().optional(),
  current_period_end: z.iso.datetime().optional(),
  cancel_at_period_end: z.boolean(),
  canceled_at: z.iso.datetime().optional(),
  trial_end: z.iso.datetime().optional(),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime().optional(),
  plan: planResponse.optional(),
});

const checkoutResponse = z.object({ session_id: z.string(), session_url: z.string() });

const subscriptionStatusResponse = z.object({
  status: z.string(),
  current_period_start: z.iso.datetime().optional(),
  current_period_end: z.iso.datetime().optional(),
  cancel_at_period_end: z.boolean(),
});

const refundResponse = z.object({ refund_id: z.string(), status: z.string() });

const portalResponse = z.object({ url: z.string() });

type PlanResponse = z.infer<typeof planResponse>;
type SubscriptionResponse = z.infer<typeof subscriptionResponse>;
type CheckoutResponse = z.infer<typeof checkoutResponse>;
type SubscriptionStatusResponse = z.infer<typeof subscriptionStatusResponse>;
type RefundResponse = z.infer<typeof refundResponse>;
type PortalResponse = z.infer<typeof portalResponse>;

export {
  type CheckoutResponse,
  checkoutResponse,
  createBillingPortalBody,
  createPlanBody,
  gatewayParams,
  type PlanResponse,
  planIdParams,
  planResponse,
  planSlugParams,
  type PortalResponse,
  portalResponse,
  type RefundResponse,
  refundPaymentBody,
  refundResponse,
  type SubscriptionResponse,
  type SubscriptionStatusResponse,
  subscribeBody,
  subscriptionIdParams,
  subscriptionResponse,
  subscriptionStatusResponse,
  updatePaymentMethodBody,
  updatePlanBody,
};
