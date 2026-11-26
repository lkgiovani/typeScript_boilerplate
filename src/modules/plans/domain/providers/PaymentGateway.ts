import type { SubscriptionStatus } from '../models/Subscription';

/**
 * Ports through which the plans module talks to a payment gateway. The adapters live in
 * modules/payments (the one module allowed to import the plans domain).
 */

/** The canonical, gateway-agnostic category of a webhook event. */
enum GatewayEventType {
  SubscriptionActivated = 'subscription_activated',
  SubscriptionUpdated = 'subscription_updated',
  SubscriptionCanceled = 'subscription_canceled',
  PaymentSucceeded = 'payment_succeeded',
  PaymentFailed = 'payment_failed',
  CheckoutCompleted = 'checkout_completed',
  Unknown = 'unknown',
}

/** A webhook event after the adapter translated it: nothing in it uses the gateway's own vocabulary. */
interface GatewayEvent {
  type: GatewayEventType;
  gatewayEventId: string;
  gatewayCustomerRef?: string;
  gatewaySubscriptionRef?: string;
  /** The checkout session the event is about. */
  gatewayCheckoutSessionRef?: string;
  /** The subscription status in local terms; undefined when the gateway reported none or one with no local meaning. */
  status?: SubscriptionStatus;
  currentPeriodStart?: Date;
  currentPeriodEnd?: Date;
  cancelAtPeriodEnd: boolean;
  amountCents?: number;
  currency?: string;
  failureReason?: string;
  rawPayload: unknown;
}

interface CreateCustomerInput {
  email: string;
  name: string;
}

interface CreateCheckoutInput {
  customerId: string;
  priceId: string;
  successUrl: string;
  cancelUrl: string;
}

interface CheckoutResult {
  sessionId: string;
  sessionUrl: string;
}

/** Replaces the default payment method of a customer. */
interface UpdatePaymentMethodInput {
  customerId: string;
  paymentMethodId: string;
}

/** A refund on a prior charge; without `amountCents` the whole charge is refunded. */
interface RefundInput {
  chargeId: string;
  amountCents?: number;
  reason?: string;
}

interface RefundResult {
  refundId: string;
  status: string;
}

/** A session of the gateway-hosted billing portal. */
interface CreatePortalInput {
  customerId: string;
  returnUrl: string;
}

interface PortalResult {
  url: string;
}

/** The state of a subscription as the gateway sees it right now, in the local status vocabulary. */
interface SubscriptionStatusSnapshot {
  status?: SubscriptionStatus;
  currentPeriodStart?: Date;
  currentPeriodEnd?: Date;
  cancelAtPeriodEnd: boolean;
}

/** The billing operations the use cases need. */
interface PaymentGateway {
  /** Identifies the gateway (e.g. "stripe"); it scopes every reference stored locally. */
  readonly name: string;
  /** Returns the gateway customer id. */
  createCustomer(input: CreateCustomerInput): Promise<string>;
  createCheckoutSession(input: CreateCheckoutInput): Promise<CheckoutResult>;
  cancelSubscription(subscriptionId: string): Promise<void>;
  getSubscriptionStatus(subscriptionId: string): Promise<SubscriptionStatusSnapshot>;
  updatePaymentMethod(input: UpdatePaymentMethodInput): Promise<void>;
  refundPayment(input: RefundInput): Promise<RefundResult>;
  createBillingPortalSession(input: CreatePortalInput): Promise<PortalResult>;
}

/** Authenticates and translates an incoming webhook. Consumed by the webhook HTTP adapter. */
interface WebhookParser {
  readonly name: string;
  /** The request header that carries the signature. */
  readonly signatureHeader: string;
  /** Verifies the signature over the raw body and returns the canonical event. Throws when it does not match. */
  parseEvent(payload: Uint8Array, signature: string): Promise<GatewayEvent>;
}

export {
  type CheckoutResult,
  type CreateCheckoutInput,
  type CreateCustomerInput,
  type CreatePortalInput,
  type GatewayEvent,
  GatewayEventType,
  type PaymentGateway,
  type PortalResult,
  type RefundInput,
  type RefundResult,
  type SubscriptionStatusSnapshot,
  type UpdatePaymentMethodInput,
  type WebhookParser,
};
