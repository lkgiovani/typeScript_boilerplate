import { PlansErrors } from '@modules/plans/domain/errors';
import type {
  CheckoutResult,
  CreateCheckoutInput,
  CreateCustomerInput,
  CreatePortalInput,
  GatewayEvent,
  PaymentGateway,
  PortalResult,
  RefundInput,
  RefundResult,
  SubscriptionStatusSnapshot,
  UpdatePaymentMethodInput,
  WebhookParser,
} from '@modules/plans/domain/providers/PaymentGateway';
import { trace } from '@shared/infra/decorators/trace';
import Stripe from 'stripe';
import { mapEvent, mapSubscriptionStatus } from './eventMapper';

/** Identifies this adapter in configuration, routes and stored references. */
const STRIPE_GATEWAY_NAME = 'stripe';

interface StripeGatewayConfig {
  secretKey: string;
  webhookSecret: string;
}

const fromUnix = (seconds: number | null | undefined): Date | undefined =>
  seconds ? new Date(seconds * 1000) : undefined;

/** PaymentGateway and WebhookParser on top of the Stripe API. */
class StripeGateway implements PaymentGateway, WebhookParser {
  readonly name = STRIPE_GATEWAY_NAME;
  readonly signatureHeader = 'Stripe-Signature';
  private stripeClient?: Stripe;

  constructor(private readonly config: StripeGatewayConfig) {}

  /**
   * Built on first use, so the adapter can be constructed in tests without a key. The environment
   * validation (config/env.ts) refuses to start with PAYMENT_GATEWAY=stripe and an empty key.
   */
  private get stripe(): Stripe {
    this.stripeClient ??= new Stripe(this.config.secretKey);
    return this.stripeClient;
  }

  @trace()
  async createCustomer(input: CreateCustomerInput): Promise<string> {
    const customer = await this.stripe.customers.create({ email: input.email, name: input.name });
    return customer.id;
  }

  @trace()
  async createCheckoutSession(input: CreateCheckoutInput): Promise<CheckoutResult> {
    const session = await this.stripe.checkout.sessions.create({
      customer: input.customerId,
      mode: 'subscription',
      line_items: [{ price: input.priceId, quantity: 1 }],
      success_url: input.successUrl,
      cancel_url: input.cancelUrl,
    });
    return { sessionId: session.id, sessionUrl: session.url ?? '' };
  }

  @trace()
  async expireCheckoutSession(sessionId: string): Promise<boolean> {
    const session = await this.stripe.checkout.sessions.retrieve(sessionId);
    if (session.status === 'complete') return false;
    if (session.status === 'open') {
      try {
        await this.stripe.checkout.sessions.expire(sessionId);
      } catch (error) {
        // It may have been completed between the two calls: ask again before giving up.
        const again = await this.stripe.checkout.sessions.retrieve(sessionId);
        if (again.status === 'complete') return false;
        if (again.status !== 'expired') throw error;
      }
    }
    return true;
  }

  @trace()
  async cancelSubscription(subscriptionId: string): Promise<void> {
    await this.stripe.subscriptions.cancel(subscriptionId);
  }

  @trace()
  async getSubscriptionStatus(subscriptionId: string): Promise<SubscriptionStatusSnapshot> {
    const subscription = await this.stripe.subscriptions.retrieve(subscriptionId);
    // Since the "basil" API the billing period lives on the subscription items.
    const item = subscription.items.data[0];
    return {
      status: mapSubscriptionStatus(subscription.status),
      cancelAtPeriodEnd: subscription.cancel_at_period_end,
      currentPeriodStart: fromUnix(item?.current_period_start),
      currentPeriodEnd: fromUnix(item?.current_period_end),
    };
  }

  /** Attaches the payment method to the customer and makes it the default for invoices. */
  @trace()
  async updatePaymentMethod(input: UpdatePaymentMethodInput): Promise<void> {
    await this.stripe.paymentMethods.attach(input.paymentMethodId, { customer: input.customerId });
    await this.stripe.customers.update(input.customerId, {
      invoice_settings: { default_payment_method: input.paymentMethodId },
    });
  }

  /** Refunds only a charge billed to the expected customer. */
  @trace()
  async refundPayment(input: RefundInput): Promise<RefundResult> {
    const charge = await this.stripe.charges.retrieve(input.chargeId);
    const owner = typeof charge.customer === 'string' ? charge.customer : charge.customer?.id;
    if (owner !== input.customerId) throw PlansErrors.chargeNotOfSubscription();

    const refund = await this.stripe.refunds.create({
      charge: input.chargeId,
      amount: input.amountCents,
      reason: input.reason ? (input.reason as Stripe.RefundCreateParams.Reason) : undefined,
    });
    return { refundId: refund.id, status: refund.status ?? '' };
  }

  @trace()
  async createBillingPortalSession(input: CreatePortalInput): Promise<PortalResult> {
    const session = await this.stripe.billingPortal.sessions.create({
      customer: input.customerId,
      return_url: input.returnUrl,
    });
    return { url: session.url };
  }

  /** Verifies the Stripe-Signature over the raw body. Under Bun the SDK only verifies asynchronously (Web Crypto). */
  @trace()
  async parseEvent(payload: Uint8Array, signature: string): Promise<GatewayEvent> {
    // An HMAC with an empty key can be computed by anyone: never treat it as proof.
    if (!this.config.webhookSecret) throw PlansErrors.invalidWebhookSignature();
    const event = await Stripe.webhooks.constructEventAsync(Buffer.from(payload), signature, this.config.webhookSecret);
    return mapEvent(event);
  }
}

export { STRIPE_GATEWAY_NAME, StripeGateway, type StripeGatewayConfig };
