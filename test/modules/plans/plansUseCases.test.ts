import { describe, expect, test } from 'bun:test';
import { MockPaymentGateway } from '@modules/payments/infra/mock/MockPaymentGateway';
import { CancelSubscriptionUseCase } from '@modules/plans/application/usecases/CancelSubscriptionUseCase';
import { CheckFeatureAccessUseCase } from '@modules/plans/application/usecases/CheckFeatureAccessUseCase';
import { GetSubscriptionStatusUseCase } from '@modules/plans/application/usecases/GetSubscriptionStatusUseCase';
import { HandleWebhookUseCase } from '@modules/plans/application/usecases/HandleWebhookUseCase';
import { SubscribeUseCase } from '@modules/plans/application/usecases/SubscribeUseCase';
import { Plan } from '@modules/plans/domain/models/Plan';
import { Subscription, SubscriptionStatus } from '@modules/plans/domain/models/Subscription';
import { type GatewayEvent, GatewayEventType } from '@modules/plans/domain/providers/PaymentGateway';
import { ExceptionCode } from '@shared/domain/enums/ExceptionCode';
import { fakeLogger, inlineTx } from '../../fakes';
import {
  fakeAccounts,
  InMemoryBillingCustomerRepository,
  InMemoryPaymentEventRepository,
  InMemoryPlanRepository,
  InMemorySubscriptionRepository,
} from './fakes';

const code = (value: ExceptionCode) => expect.objectContaining({ code: value });

async function catalog(...plans: Plan[]): Promise<InMemoryPlanRepository> {
  const repository = new InMemoryPlanRepository();
  for (const plan of plans) await repository.add(plan);
  return repository;
}

function sellablePlan(slug = 'pro', features: Record<string, unknown> = {}): Plan {
  return Plan.create({
    name: 'Pro',
    slug,
    billingInterval: 'monthly',
    gatewayPriceId: `price_${slug}`,
    gatewayName: 'stripe',
    features,
  });
}

function activeSubscription(userId = 7, planId = 1, gatewayId = 'sub_1'): Subscription {
  const subscription = Subscription.startCheckout(userId, planId, 'stripe', 'cus_1');
  subscription.activate(gatewayId);
  return subscription;
}

describe('SubscribeUseCase', () => {
  test('creates the gateway customer once and reuses it', async () => {
    const subscriptions = new InMemorySubscriptionRepository();
    const customers = new InMemoryBillingCustomerRepository();
    const gateway = new MockPaymentGateway('stripe');
    const subscribe = new SubscribeUseCase(
      await catalog(sellablePlan()),
      subscriptions,
      customers,
      fakeAccounts({ id: 7, name: 'Ana', email: 'ana@example.com' }),
      gateway,
    );
    const input = { userId: 7, planSlug: 'pro', successUrl: 's', cancelUrl: 'c' };

    const out = await subscribe.execute(input);

    expect(out.sessionId).toBe('cs_mock_session_123');
    expect(gateway.calls.createCustomer).toEqual([{ email: 'ana@example.com', name: 'Ana' }]);
    expect(customers.rows).toEqual([
      { userId: 7, gatewayName: 'stripe', gatewayCustomerId: 'cus_mock_ana@example.com' },
    ]);
    expect(subscriptions.rows[0]?.snapshot()).toMatchObject({
      status: SubscriptionStatus.Incomplete,
      checkoutSessionId: 'cs_mock_session_123',
      gatewayCustomerId: 'cus_mock_ana@example.com',
    });

    await subscribe.execute(input);
    expect(gateway.calls.createCustomer).toHaveLength(1);
    expect(gateway.calls.createCheckoutSession[1]).toMatchObject({
      customerId: 'cus_mock_ana@example.com',
      priceId: 'price_pro',
    });
  });

  test('rejects a user already entitled without calling the gateway', async () => {
    const subscriptions = new InMemorySubscriptionRepository();
    subscriptions.seed(activeSubscription());
    const gateway = new MockPaymentGateway('stripe');
    const subscribe = new SubscribeUseCase(
      await catalog(sellablePlan()),
      subscriptions,
      new InMemoryBillingCustomerRepository(),
      fakeAccounts(),
      gateway,
    );

    await expect(subscribe.execute({ userId: 7, planSlug: 'pro', successUrl: 's', cancelUrl: 'c' })).rejects.toThrow(
      'user already has an active subscription',
    );
    expect(gateway.calls.createCheckoutSession).toHaveLength(0);
  });

  test('a plan without gateway price cannot be sold', async () => {
    const free = Plan.create({ name: 'Free', slug: 'free', billingInterval: 'monthly', gatewayName: 'stripe' });
    const gateway = new MockPaymentGateway('stripe');
    const subscribe = new SubscribeUseCase(
      await catalog(free),
      new InMemorySubscriptionRepository(),
      new InMemoryBillingCustomerRepository(),
      fakeAccounts(),
      gateway,
    );

    await expect(subscribe.execute({ userId: 7, planSlug: 'free', successUrl: 's', cancelUrl: 'c' })).rejects.toThrow(
      code(ExceptionCode.InvalidArgument),
    );
    expect(gateway.calls.createCustomer).toHaveLength(0);
  });

  test('a gateway failure is reportable and keeps the cause', async () => {
    const gateway = new MockPaymentGateway('stripe');
    const cause = new Error('stripe down');
    gateway.failures.createCheckoutSession = cause;
    const subscribe = new SubscribeUseCase(
      await catalog(sellablePlan()),
      new InMemorySubscriptionRepository(),
      new InMemoryBillingCustomerRepository(),
      fakeAccounts(),
      gateway,
    );

    await expect(subscribe.execute({ userId: 7, planSlug: 'pro', successUrl: 's', cancelUrl: 'c' })).rejects.toThrow(
      expect.objectContaining({ code: ExceptionCode.Internal, reportable: true, cause }),
    );
  });
});

describe('HandleWebhookUseCase', () => {
  function setup() {
    const subscriptions = new InMemorySubscriptionRepository();
    const events = new InMemoryPaymentEventRepository();
    const logger = fakeLogger();
    const handle = new HandleWebhookUseCase(subscriptions, events, inlineTx, logger);
    const deliver = (event: Partial<GatewayEvent> & Pick<GatewayEvent, 'type' | 'gatewayEventId'>) =>
      handle.execute({ gatewayName: 'stripe', event: { cancelAtPeriodEnd: false, rawPayload: {}, ...event } });
    return { subscriptions, events, logger, deliver };
  }

  test('checkout completed activates the pending subscription and marks the event processed', async () => {
    const { subscriptions, events, deliver } = setup();
    subscriptions.seed(Subscription.startCheckout(7, 1, 'stripe', 'cus_1'));

    await deliver({
      type: GatewayEventType.CheckoutCompleted,
      gatewayEventId: 'evt_1',
      gatewayCustomerRef: 'cus_1',
      gatewaySubscriptionRef: 'sub_1',
    });

    expect(subscriptions.rows[0]?.status).toBe(SubscriptionStatus.Active);
    expect(subscriptions.rows[0]?.gatewaySubscriptionId).toBe('sub_1');
    expect(events.get('stripe', 'evt_1')?.processed).toBe(true);
  });

  test('checkout completed activates the session that was paid, not another open checkout', async () => {
    const { subscriptions, deliver } = setup();
    subscriptions.seed(Subscription.startCheckout(7, 1, 'stripe', 'cus_1', 'cs_a'));
    subscriptions.seed(Subscription.startCheckout(7, 2, 'stripe', 'cus_1', 'cs_b'));

    await deliver({
      type: GatewayEventType.CheckoutCompleted,
      gatewayEventId: 'evt_b',
      gatewayCustomerRef: 'cus_1',
      gatewayCheckoutSessionRef: 'cs_b',
    });

    expect(subscriptions.rows.map(sub => sub.status)).toEqual([
      SubscriptionStatus.Incomplete,
      SubscriptionStatus.Active,
    ]);
  });

  test('a duplicate delivery is applied once', async () => {
    const { subscriptions, events, deliver } = setup();
    subscriptions.seed(activeSubscription());

    await deliver({
      type: GatewayEventType.SubscriptionCanceled,
      gatewayEventId: 'evt_2',
      gatewaySubscriptionRef: 'sub_1',
    });
    const saves = events.saves;

    // Same event id again, now describing something else: it must be ignored.
    await deliver({
      type: GatewayEventType.PaymentSucceeded,
      gatewayEventId: 'evt_2',
      gatewaySubscriptionRef: 'sub_1',
    });

    expect(subscriptions.rows[0]?.status).toBe(SubscriptionStatus.Canceled);
    expect(events.saves).toBe(saves);
  });

  test('a failed event stays unprocessed with its reason, and the retry applies it', async () => {
    const { subscriptions, events, deliver } = setup();
    subscriptions.seed(Subscription.startCheckout(7, 1, 'stripe', 'cus_1'));
    subscriptions.saveError = new Error('db down');
    const event = {
      type: GatewayEventType.CheckoutCompleted,
      gatewayEventId: 'evt_3',
      gatewayCustomerRef: 'cus_1',
      gatewaySubscriptionRef: 'sub_1',
    };

    await expect(deliver(event)).rejects.toThrow('db down');
    expect(events.get('stripe', 'evt_3')?.snapshot()).toMatchObject({ processed: false, error: 'db down' });

    subscriptions.saveError = undefined;
    await deliver(event);
    expect(subscriptions.rows[0]?.status).toBe(SubscriptionStatus.Active);
    expect(events.get('stripe', 'evt_3')?.snapshot()).toMatchObject({ processed: true, error: null });
  });

  test('subscription updated syncs status and cancel at period end', async () => {
    const { subscriptions, deliver } = setup();
    subscriptions.seed(activeSubscription());

    await deliver({
      type: GatewayEventType.SubscriptionUpdated,
      gatewayEventId: 'evt_4',
      gatewaySubscriptionRef: 'sub_1',
      status: SubscriptionStatus.PastDue,
      cancelAtPeriodEnd: true,
    });

    expect(subscriptions.rows[0]?.snapshot()).toMatchObject({
      status: SubscriptionStatus.PastDue,
      cancelAtPeriodEnd: true,
    });
  });

  test('payment succeeded/failed move the subscription between active and past due', async () => {
    const { subscriptions, deliver } = setup();
    subscriptions.seed(activeSubscription());
    const end = new Date('2026-03-01T00:00:00Z');

    await deliver({ type: GatewayEventType.PaymentFailed, gatewayEventId: 'evt_5', gatewaySubscriptionRef: 'sub_1' });
    expect(subscriptions.rows[0]?.status).toBe(SubscriptionStatus.PastDue);

    await deliver({
      type: GatewayEventType.PaymentSucceeded,
      gatewayEventId: 'evt_6',
      gatewaySubscriptionRef: 'sub_1',
      currentPeriodEnd: end,
    });
    expect(subscriptions.rows[0]?.snapshot()).toMatchObject({
      status: SubscriptionStatus.Active,
      currentPeriodEnd: end,
    });
  });

  test('unknown events and unknown subscriptions are acknowledged', async () => {
    const { events, logger, deliver } = setup();

    await deliver({ type: GatewayEventType.Unknown, gatewayEventId: 'evt_7' });
    await deliver({
      type: GatewayEventType.SubscriptionCanceled,
      gatewayEventId: 'evt_8',
      gatewaySubscriptionRef: 'sub_x',
    });

    expect(events.get('stripe', 'evt_7')?.processed).toBe(true);
    expect(events.get('stripe', 'evt_8')?.processed).toBe(true);
    expect(logger.warnings.map(entry => entry.message)).toContain('gateway event for a subscription unknown locally');
  });
});

describe('subscription use cases', () => {
  test('cancel proceeds locally when the gateway refuses', async () => {
    const subscriptions = new InMemorySubscriptionRepository();
    subscriptions.seed(activeSubscription());
    const gateway = new MockPaymentGateway('stripe');
    gateway.failures.cancelSubscription = new Error('already canceled');
    const logger = fakeLogger();

    await new CancelSubscriptionUseCase(subscriptions, gateway, logger).execute({ userId: 7 });

    expect(gateway.calls.cancelSubscription).toEqual(['sub_1']);
    expect(subscriptions.rows[0]?.status).toBe(SubscriptionStatus.Canceled);
    expect(logger.warnings).toHaveLength(1);
  });

  test('status needs a gateway subscription', async () => {
    const subscriptions = new InMemorySubscriptionRepository();
    const pendingThenActivated = Subscription.startCheckout(7, 1, 'stripe', 'cus_1');
    pendingThenActivated.activate();
    subscriptions.seed(pendingThenActivated);

    await expect(
      new GetSubscriptionStatusUseCase(subscriptions, new MockPaymentGateway('stripe')).execute({ userId: 7 }),
    ).rejects.toThrow('Subscription not found');
  });

  test('feature access requires an active subscription whose plan has the feature', async () => {
    const plans = await catalog(sellablePlan('pro', { export: true }));
    const subscriptions = new InMemorySubscriptionRepository();
    const check = new CheckFeatureAccessUseCase(subscriptions, plans);

    await expect(check.execute({ userId: 7, feature: 'export' })).rejects.toThrow('active subscription required');

    subscriptions.seed(activeSubscription(7, 1));
    expect(await check.execute({ userId: 7, feature: 'export' })).toEqual({ subscriptionId: 1, planSlug: 'pro' });
    await expect(check.execute({ userId: 7, feature: 'api' })).rejects.toThrow('plan does not include feature: api');
  });
});
