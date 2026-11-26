import { PlansErrors } from '../errors';

/** The local state of a subscription. Gateway adapters translate their own vocabulary into these values. */
enum SubscriptionStatus {
  Active = 'active',
  Trialing = 'trialing',
  PastDue = 'past_due',
  Canceled = 'canceled',
  Incomplete = 'incomplete',
  Expired = 'expired',
}

function isSubscriptionStatus(value: string): value is SubscriptionStatus {
  return (Object.values(SubscriptionStatus) as string[]).includes(value);
}

/** Statuses that entitle the user to the plan. */
const ENTITLED_STATUSES: readonly SubscriptionStatus[] = [SubscriptionStatus.Active, SubscriptionStatus.Trialing];

/** Statuses of a subscription still alive at the gateway (a checkout in progress or a running subscription). */
const OPEN_STATUSES: readonly SubscriptionStatus[] = [
  SubscriptionStatus.Active,
  SubscriptionStatus.Trialing,
  SubscriptionStatus.PastDue,
  SubscriptionStatus.Incomplete,
];

function grantsAccess(status: SubscriptionStatus): boolean {
  return ENTITLED_STATUSES.includes(status);
}

/** The persisted state of a Subscription. */
interface SubscriptionSnapshot {
  id: number;
  userId: number;
  planId: number;
  status: SubscriptionStatus;
  gatewaySubscriptionId: string | null;
  gatewayCustomerId: string | null;
  /** The checkout session that created the subscription: identifies which pending subscription was paid. */
  checkoutSessionId: string | null;
  gatewayName: string;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  canceledAt: Date | null;
  trialEnd: Date | null;
  createdAt: Date;
  updatedAt: Date | null;
}

/**
 * A user's subscription to a plan. The payment gateway is the source of truth for billing facts; the
 * methods below record those facts and keep the local state consistent.
 */
class Subscription {
  private constructor(private state: SubscriptionSnapshot) {}

  /** The subscription that waits for a gateway checkout session to complete. */
  static startCheckout(
    userId: number,
    planId: number,
    gatewayName: string,
    gatewayCustomerId: string,
    checkoutSessionId?: string,
  ): Subscription {
    return new Subscription({
      id: 0,
      userId,
      planId,
      status: SubscriptionStatus.Incomplete,
      gatewaySubscriptionId: null,
      gatewayCustomerId,
      checkoutSessionId: checkoutSessionId || null,
      gatewayName,
      currentPeriodStart: null,
      currentPeriodEnd: null,
      cancelAtPeriodEnd: false,
      canceledAt: null,
      trialEnd: null,
      createdAt: new Date(),
      updatedAt: null,
    });
  }

  /** Rebuilds a subscription from storage. For repositories only. */
  static restore(snapshot: SubscriptionSnapshot): Subscription {
    return new Subscription({ ...snapshot });
  }

  /** The state to be persisted or presented. */
  snapshot(): SubscriptionSnapshot {
    return { ...this.state };
  }

  get id(): number {
    return this.state.id;
  }

  get userId(): number {
    return this.state.userId;
  }

  get planId(): number {
    return this.state.planId;
  }

  get status(): SubscriptionStatus {
    return this.state.status;
  }

  /** The gateway reference, once the checkout completed. */
  get gatewaySubscriptionId(): string | null {
    return this.state.gatewaySubscriptionId || null;
  }

  /** The gateway customer the subscription is billed to. */
  get gatewayCustomerId(): string | null {
    return this.state.gatewayCustomerId || null;
  }

  /** The checkout completed. The gateway subscription reference is attached when the gateway reports one. */
  activate(gatewaySubscriptionId?: string): void {
    this.state.status = SubscriptionStatus.Active;
    if (gatewaySubscriptionId) this.state.gatewaySubscriptionId = gatewaySubscriptionId;
  }

  /** A paid invoice: the subscription is active for the reported billing period. */
  confirmPayment(periodStart?: Date, periodEnd?: Date): void {
    this.state.status = SubscriptionStatus.Active;
    if (periodStart) this.state.currentPeriodStart = periodStart;
    if (periodEnd) this.state.currentPeriodEnd = periodEnd;
  }

  /** A failed payment. */
  markPastDue(): void {
    this.state.status = SubscriptionStatus.PastDue;
  }

  /** Mirrors a subscription update reported by the gateway. An undefined status means the gateway reported none. */
  syncFromGateway(status: string | undefined, cancelAtPeriodEnd: boolean): void {
    if (status) {
      if (!isSubscriptionStatus(status)) throw PlansErrors.invalidSubscriptionStatus(status);
      this.state.status = status;
    }
    this.state.cancelAtPeriodEnd = cancelAtPeriodEnd;
  }

  /** Ends the subscription. Canceling twice keeps the first date. */
  cancel(now: Date): void {
    this.state.status = SubscriptionStatus.Canceled;
    this.state.canceledAt ??= now;
  }
}

export {
  ENTITLED_STATUSES,
  grantsAccess,
  isSubscriptionStatus,
  OPEN_STATUSES,
  Subscription,
  type SubscriptionSnapshot,
  SubscriptionStatus,
};
