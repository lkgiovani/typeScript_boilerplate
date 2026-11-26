import { SubscriptionStatus } from '@modules/plans/domain/models/Subscription';
import { type GatewayEvent, GatewayEventType } from '@modules/plans/domain/providers/PaymentGateway';

/** The fields of a Stripe event the mapper reads (a verified `Stripe.Event` satisfies it). */
interface StripeEventLike {
  id: string;
  type: string;
  data?: { object?: unknown };
}

type JsonObject = Record<string, unknown>;

function asObject(value: unknown): JsonObject {
  return value !== null && typeof value === 'object' ? (value as JsonObject) : {};
}

function text(object: JsonObject, key: string): string | undefined {
  const value = object[key];
  return typeof value === 'string' && value !== '' ? value : undefined;
}

function unixTime(object: JsonObject, key: string): Date | undefined {
  const value = object[key];
  return typeof value === 'number' ? new Date(value * 1000) : undefined;
}

/**
 * The subscription an invoice belongs to. Since the 2025 "basil" API it lives under
 * `parent.subscription_details`; older API versions keep it at the top level.
 */
function invoiceSubscription(invoice: JsonObject): string | undefined {
  return text(invoice, 'subscription') ?? text(asObject(asObject(invoice.parent).subscription_details), 'subscription');
}

/**
 * Translates Stripe's subscription vocabulary into the local one, so nothing Stripe-specific crosses
 * the adapter. Statuses with no local meaning map to undefined (the local status is left untouched).
 */
function mapSubscriptionStatus(stripeStatus: string): SubscriptionStatus | undefined {
  switch (stripeStatus) {
    case 'active':
      return SubscriptionStatus.Active;
    case 'trialing':
      return SubscriptionStatus.Trialing;
    case 'past_due':
    case 'unpaid':
    case 'paused':
      // Payment is owed or missing: the user is not entitled until it is settled.
      return SubscriptionStatus.PastDue;
    case 'canceled':
      return SubscriptionStatus.Canceled;
    case 'incomplete':
      return SubscriptionStatus.Incomplete;
    case 'incomplete_expired':
      return SubscriptionStatus.Expired;
    default:
      return undefined;
  }
}

/** Translates a Stripe event into the canonical GatewayEvent. The object is read defensively. */
function mapEvent(event: StripeEventLike): GatewayEvent {
  const object = asObject(event.data?.object);
  const base = { gatewayEventId: event.id, cancelAtPeriodEnd: false, rawPayload: event };

  switch (event.type) {
    case 'checkout.session.completed':
      return {
        ...base,
        type: GatewayEventType.CheckoutCompleted,
        gatewayCheckoutSessionRef: text(object, 'id'),
        gatewayCustomerRef: text(object, 'customer'),
        gatewaySubscriptionRef: text(object, 'subscription'),
      };

    case 'invoice.paid': {
      const amount = object.amount_paid;
      return {
        ...base,
        type: GatewayEventType.PaymentSucceeded,
        gatewaySubscriptionRef: invoiceSubscription(object),
        currentPeriodStart: unixTime(object, 'period_start'),
        currentPeriodEnd: unixTime(object, 'period_end'),
        amountCents: typeof amount === 'number' ? amount : undefined,
        currency: text(object, 'currency'),
      };
    }

    case 'invoice.payment_failed':
      return {
        ...base,
        type: GatewayEventType.PaymentFailed,
        gatewaySubscriptionRef: invoiceSubscription(object),
        failureReason: text(asObject(object.last_finalization_error), 'message'),
      };

    case 'customer.subscription.updated': {
      const status = text(object, 'status');
      return {
        ...base,
        type: GatewayEventType.SubscriptionUpdated,
        gatewaySubscriptionRef: text(object, 'id'),
        status: status ? mapSubscriptionStatus(status) : undefined,
        cancelAtPeriodEnd: object.cancel_at_period_end === true,
      };
    }

    case 'customer.subscription.deleted':
      return { ...base, type: GatewayEventType.SubscriptionCanceled, gatewaySubscriptionRef: text(object, 'id') };

    default:
      return { ...base, type: GatewayEventType.Unknown };
  }
}

export { mapEvent, mapSubscriptionStatus, type StripeEventLike };
