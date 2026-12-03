import { PlansErrors } from '@modules/plans/domain/errors';
import type { BillingCustomer } from '@modules/plans/domain/models/BillingCustomer';
import { PaymentEvent } from '@modules/plans/domain/models/PaymentEvent';
import { Plan } from '@modules/plans/domain/models/Plan';
import { ENTITLED_STATUSES, OPEN_STATUSES, Subscription } from '@modules/plans/domain/models/Subscription';
import type { BillingCustomerRepository } from '@modules/plans/domain/repositories/BillingCustomerRepository';
import type { PaymentEventRepository } from '@modules/plans/domain/repositories/PaymentEventRepository';
import type { PlanRepository } from '@modules/plans/domain/repositories/PlanRepository';
import type { SubscriptionRepository } from '@modules/plans/domain/repositories/SubscriptionRepository';
import type { Account, Accounts } from '@modules/users/contract/Accounts';
import { ConflictException } from '@shared/domain/exceptions/ConflictException';

// In-memory repositories with the same contract as the TypeORM ones (NOT_FOUND, CONFLICT, ids).

class InMemoryPlanRepository implements PlanRepository {
  readonly rows: Plan[] = [];

  async add(plan: Plan): Promise<Plan> {
    if (this.rows.some(existing => existing.slug === plan.slug)) throw new ConflictException('Plan already exists');
    const stored = Plan.restore({ ...plan.snapshot(), id: this.rows.length + 1 });
    this.rows.push(stored);
    return Plan.restore(stored.snapshot());
  }

  async save(plan: Plan): Promise<Plan> {
    const index = this.rows.findIndex(existing => existing.id === plan.id);
    if (index < 0) throw PlansErrors.planNotFound();
    this.rows[index] = Plan.restore({ ...plan.snapshot(), updatedAt: new Date() });
    return Plan.restore(plan.snapshot());
  }

  async getById(id: number): Promise<Plan> {
    return this.find(plan => plan.id === id);
  }

  async getBySlug(slug: string): Promise<Plan> {
    return this.find(plan => plan.slug === slug);
  }

  async listActive(): Promise<Plan[]> {
    return this.rows.filter(plan => plan.snapshot().active);
  }

  private find(match: (plan: Plan) => boolean): Plan {
    const plan = this.rows.find(match);
    if (!plan) throw PlansErrors.planNotFound();
    return Plan.restore(plan.snapshot());
  }
}

class InMemorySubscriptionRepository implements SubscriptionRepository {
  readonly rows: Subscription[] = [];
  /** Makes `save` fail (e.g. the database is down). */
  saveError?: Error;

  /** Stores a subscription as if it had been persisted before. */
  seed(subscription: Subscription): Subscription {
    const stored = Subscription.restore({ ...subscription.snapshot(), id: this.rows.length + 1 });
    this.rows.push(stored);
    return stored;
  }

  /** Same rule as the unique index of migrations/V12: one open subscription per user. */
  async add(subscription: Subscription): Promise<Subscription> {
    const opensAnother = (sub: Subscription) =>
      sub.userId === subscription.userId &&
      OPEN_STATUSES.includes(sub.status) &&
      OPEN_STATUSES.includes(subscription.status);
    if (this.rows.some(opensAnother)) throw new ConflictException('Subscription already exists');
    return Subscription.restore(this.seed(subscription).snapshot());
  }

  async save(subscription: Subscription): Promise<Subscription> {
    if (this.saveError) throw this.saveError;
    const index = this.rows.findIndex(existing => existing.id === subscription.id);
    if (index < 0) throw PlansErrors.subscriptionNotFound();
    this.rows[index] = Subscription.restore(subscription.snapshot());
    return Subscription.restore(subscription.snapshot());
  }

  async getById(id: number): Promise<Subscription> {
    return this.find(sub => sub.id === id, PlansErrors.subscriptionNotFound);
  }

  async getActiveByUserId(userId: number): Promise<Subscription> {
    return this.find(
      sub => sub.userId === userId && ENTITLED_STATUSES.includes(sub.status),
      PlansErrors.activeSubscriptionNotFound,
    );
  }

  async getOpenByUserId(userId: number): Promise<Subscription> {
    return this.find(
      sub => sub.userId === userId && OPEN_STATUSES.includes(sub.status),
      PlansErrors.subscriptionNotFound,
    );
  }

  async getByGatewaySubscriptionId(gatewayName: string, gatewaySubscriptionId: string): Promise<Subscription> {
    return this.find(
      sub => sub.snapshot().gatewayName === gatewayName && sub.gatewaySubscriptionId === gatewaySubscriptionId,
      PlansErrors.subscriptionNotFound,
    );
  }

  async getByCheckoutSessionId(gatewayName: string, checkoutSessionId: string): Promise<Subscription> {
    return this.find(
      sub => sub.snapshot().gatewayName === gatewayName && sub.snapshot().checkoutSessionId === checkoutSessionId,
      PlansErrors.subscriptionNotFound,
    );
  }

  async getOpenByGatewayCustomerId(gatewayName: string, gatewayCustomerId: string): Promise<Subscription> {
    return this.find(
      sub =>
        sub.snapshot().gatewayName === gatewayName &&
        sub.gatewayCustomerId === gatewayCustomerId &&
        OPEN_STATUSES.includes(sub.status),
      PlansErrors.subscriptionNotFound,
    );
  }

  private find(match: (sub: Subscription) => boolean, notFound: () => Error): Subscription {
    const subscription = this.rows.find(match);
    if (!subscription) throw notFound();
    return Subscription.restore(subscription.snapshot());
  }
}

class InMemoryPaymentEventRepository implements PaymentEventRepository {
  readonly rows = new Map<string, PaymentEvent>();
  saves = 0;

  async addIfAbsent(event: PaymentEvent): Promise<void> {
    const { gatewayName, gatewayEventId } = event.snapshot();
    const key = `${gatewayName}|${gatewayEventId}`;
    if (!this.rows.has(key)) this.rows.set(key, PaymentEvent.restore({ ...event.snapshot(), id: this.rows.size + 1 }));
  }

  async lockByGatewayEventId(gatewayName: string, gatewayEventId: string): Promise<PaymentEvent> {
    return this.getByGatewayEventId(gatewayName, gatewayEventId);
  }

  async getByGatewayEventId(gatewayName: string, gatewayEventId: string): Promise<PaymentEvent> {
    const event = this.rows.get(`${gatewayName}|${gatewayEventId}`);
    if (!event) throw PlansErrors.paymentEventNotFound();
    return PaymentEvent.restore(event.snapshot());
  }

  async save(event: PaymentEvent): Promise<void> {
    const { gatewayName, gatewayEventId } = event.snapshot();
    this.saves++;
    this.rows.set(`${gatewayName}|${gatewayEventId}`, PaymentEvent.restore(event.snapshot()));
  }

  get(gatewayName: string, gatewayEventId: string): PaymentEvent | undefined {
    return this.rows.get(`${gatewayName}|${gatewayEventId}`);
  }
}

class InMemoryBillingCustomerRepository implements BillingCustomerRepository {
  readonly rows: BillingCustomer[] = [];

  async find(userId: number, gatewayName: string): Promise<BillingCustomer> {
    const customer = this.rows.find(row => row.userId === userId && row.gatewayName === gatewayName);
    if (!customer) throw PlansErrors.billingCustomerNotFound();
    return { ...customer };
  }

  async add(customer: BillingCustomer): Promise<void> {
    this.rows.push({ ...customer });
  }
}

/** `Accounts` that knows a single account. */
function fakeAccounts(account: Partial<Account> = {}): Accounts {
  const full: Account = {
    id: 7,
    name: 'Ana',
    email: 'ana@example.com',
    imgUrl: null,
    admin: false,
    active: true,
    emailVerified: true,
    source: 'LOCAL',
    metadata: null,
    lastAccess: null,
    createdAt: new Date(),
    updatedAt: null,
    ...account,
  };
  const unsupported = async (): Promise<never> => {
    throw new Error('not used by plans');
  };

  return {
    get: async () => full,
    getByEmail: async () => full,
    register: unsupported,
    authenticate: unsupported,
    confirmEmail: unsupported,
    changePassword: unsupported,
    resetPassword: unsupported,
    recordAccess: unsupported,
  };
}

export {
  fakeAccounts,
  InMemoryBillingCustomerRepository,
  InMemoryPaymentEventRepository,
  InMemoryPlanRepository,
  InMemorySubscriptionRepository,
};
