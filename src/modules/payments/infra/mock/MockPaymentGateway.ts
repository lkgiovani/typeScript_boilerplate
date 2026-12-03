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

const MOCK_GATEWAY_NAME = 'mock';

/**
 * Programmable in-memory gateway for tests and for running the app without gateway credentials.
 * It records every call; tests preload the results (or errors) they need. Webhooks are rejected until
 * `nextEvent` is set, so it never accepts unsigned events by accident.
 */
class MockPaymentGateway implements PaymentGateway, WebhookParser {
  readonly signatureHeader = 'Mock-Signature';

  readonly calls = {
    createCustomer: [] as CreateCustomerInput[],
    createCheckoutSession: [] as CreateCheckoutInput[],
    expireCheckoutSession: [] as string[],
    cancelSubscription: [] as string[],
    getSubscriptionStatus: [] as string[],
    updatePaymentMethod: [] as UpdatePaymentMethodInput[],
    refundPayment: [] as RefundInput[],
    createBillingPortalSession: [] as CreatePortalInput[],
    parseEvent: [] as Array<{ payload: string; signature: string }>,
  };

  /** Session id of the next checkout (then back to the default). */
  nextCheckoutSessionId?: string;
  /** What `parseEvent` returns; unset means "invalid signature". */
  nextEvent?: GatewayEvent;
  subscriptionStatus: SubscriptionStatusSnapshot = { status: undefined, cancelAtPeriodEnd: false };
  refundResult: RefundResult = { refundId: 're_mock_123', status: 'succeeded' };
  portalResult: PortalResult = { url: 'https://billing.example.com/mock/portal' };
  /** Sessions reported as already paid by `expireCheckoutSession`; any other session is closed. */
  completedCheckoutSessions = new Set<string>();
  /** Owner of each charge; a refund of a charge listed here for another customer is refused. */
  chargeCustomers: Record<string, string> = {};
  /** Makes the named operation fail with this error. */
  failures: Partial<Record<keyof MockPaymentGateway['calls'], Error>> = {};

  constructor(readonly name: string = MOCK_GATEWAY_NAME) {}

  async createCustomer(input: CreateCustomerInput): Promise<string> {
    this.record('createCustomer', input);
    return `cus_mock_${input.email}`;
  }

  async createCheckoutSession(input: CreateCheckoutInput): Promise<CheckoutResult> {
    this.record('createCheckoutSession', input);
    const sessionId = this.nextCheckoutSessionId ?? 'cs_mock_session_123';
    this.nextCheckoutSessionId = undefined;
    return { sessionId, sessionUrl: `https://checkout.example.com/mock/${sessionId}` };
  }

  async expireCheckoutSession(sessionId: string): Promise<boolean> {
    this.record('expireCheckoutSession', sessionId);
    return !this.completedCheckoutSessions.has(sessionId);
  }

  async cancelSubscription(subscriptionId: string): Promise<void> {
    this.record('cancelSubscription', subscriptionId);
  }

  async getSubscriptionStatus(subscriptionId: string): Promise<SubscriptionStatusSnapshot> {
    this.record('getSubscriptionStatus', subscriptionId);
    return this.subscriptionStatus;
  }

  async updatePaymentMethod(input: UpdatePaymentMethodInput): Promise<void> {
    this.record('updatePaymentMethod', input);
  }

  async refundPayment(input: RefundInput): Promise<RefundResult> {
    this.record('refundPayment', input);
    const owner = this.chargeCustomers[input.chargeId];
    if (owner !== undefined && owner !== input.customerId) throw PlansErrors.chargeNotOfSubscription();
    return this.refundResult;
  }

  async createBillingPortalSession(input: CreatePortalInput): Promise<PortalResult> {
    this.record('createBillingPortalSession', input);
    return this.portalResult;
  }

  async parseEvent(payload: Uint8Array, signature: string): Promise<GatewayEvent> {
    this.record('parseEvent', { payload: new TextDecoder().decode(payload), signature });
    if (!this.nextEvent) throw new Error('mock: parseEvent not stubbed');
    return this.nextEvent;
  }

  private record<K extends keyof MockPaymentGateway['calls']>(
    operation: K,
    input: MockPaymentGateway['calls'][K][number],
  ): void {
    (this.calls[operation] as unknown[]).push(input);
    const failure = this.failures[operation];
    if (failure) throw failure;
  }
}

export { MOCK_GATEWAY_NAME, MockPaymentGateway };
