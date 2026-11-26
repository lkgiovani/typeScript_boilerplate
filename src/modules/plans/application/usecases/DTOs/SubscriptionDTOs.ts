import type { PlanOutput } from '@modules/plans/application/usecases/DTOs/PlanDTOs';
import type { GatewayEvent } from '@modules/plans/domain/providers/PaymentGateway';

/** The response model of a subscription, with its plan when loaded. */
interface SubscriptionOutput {
  id: number;
  userId: number;
  planId: number;
  status: string;
  gatewaySubscriptionId: string | null;
  gatewayCustomerId: string | null;
  gatewayName: string;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  canceledAt: Date | null;
  trialEnd: Date | null;
  createdAt: Date;
  updatedAt: Date | null;
  plan?: PlanOutput;
}

/** Starts a checkout. */
interface SubscribeInput {
  userId: number;
  planSlug: string;
  successUrl: string;
  cancelUrl: string;
}

/** The gateway checkout session the client must open. */
interface SubscribeOutput {
  sessionId: string;
  sessionUrl: string;
}

/** Identifies the user whose active subscription is the target. */
interface UserSubscriptionInput {
  userId: number;
}

/** The live state of the subscription at the gateway. */
interface GetSubscriptionStatusOutput {
  status: string;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
}

interface UpdatePaymentMethodInput {
  userId: number;
  paymentMethodId: string;
}

interface CreateBillingPortalInput {
  userId: number;
  returnUrl: string;
}

interface CreateBillingPortalOutput {
  url: string;
}

interface RefundPaymentInput {
  subscriptionId: number;
  chargeId: string;
  amountCents?: number;
  reason?: string;
}

interface RefundPaymentOutput {
  refundId: string;
  status: string;
}

/** Whether a user may use a feature. */
interface CheckFeatureAccessInput {
  userId: number;
  feature: string;
}

/** The subscription that grants the feature. */
interface CheckFeatureAccessOutput {
  subscriptionId: number;
  planSlug: string;
}

/** An already authenticated, canonical gateway event. */
interface HandleWebhookInput {
  gatewayName: string;
  event: GatewayEvent;
}

export type {
  CheckFeatureAccessInput,
  CheckFeatureAccessOutput,
  CreateBillingPortalInput,
  CreateBillingPortalOutput,
  GetSubscriptionStatusOutput,
  HandleWebhookInput,
  RefundPaymentInput,
  RefundPaymentOutput,
  SubscribeInput,
  SubscribeOutput,
  SubscriptionOutput,
  UpdatePaymentMethodInput,
  UserSubscriptionInput,
};
