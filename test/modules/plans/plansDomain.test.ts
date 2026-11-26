import { describe, expect, test } from 'bun:test';
import { PaymentEvent } from '@modules/plans/domain/models/PaymentEvent';
import { BillingInterval, DEFAULT_CURRENCY, type NewPlanParams, Plan } from '@modules/plans/domain/models/Plan';
import { grantsAccess, Subscription, SubscriptionStatus } from '@modules/plans/domain/models/Subscription';
import { ExceptionCode } from '@shared/domain/enums/ExceptionCode';

const code = (value: ExceptionCode) => expect.objectContaining({ code: value });

function validPlan(overrides: Partial<NewPlanParams> = {}): Plan {
  return Plan.create({ name: 'Pro', slug: 'pro', billingInterval: 'monthly', gatewayName: 'stripe', ...overrides });
}

describe('Plan', () => {
  test('create applies the defaults', () => {
    expect(validPlan().snapshot()).toMatchObject({
      currency: DEFAULT_CURRENCY,
      features: {},
      active: true,
      priceCents: 0,
      billingInterval: BillingInterval.Monthly,
    });
  });

  test.each([
    ['missing name', { name: '' }],
    ['missing slug', { slug: '' }],
    ['invalid interval', { billingInterval: 'weekly' }],
    ['features not an object', { features: [1] }],
    ['null features', { features: null }],
  ])('create rejects %s', (_case, overrides) => {
    expect(() => validPlan(overrides)).toThrow(code(ExceptionCode.InvalidArgument));
  });

  test.each([
    ['empty name', { name: '' }],
    ['invalid interval', { billingInterval: 'weekly' }],
    ['empty currency', { currency: '' }],
  ])('apply holds updates to the creation rules: %s', (_case, changes) => {
    const plan = validPlan();
    const before = plan.snapshot();

    expect(() => plan.apply(changes)).toThrow(code(ExceptionCode.InvalidArgument));
    expect(plan.snapshot()).toEqual(before);
  });

  test('apply is all or nothing', () => {
    const plan = validPlan();

    expect(() => plan.apply({ name: 'Enterprise', billingInterval: 'weekly' })).toThrow();
    expect(plan.snapshot().name).toBe('Pro');
  });

  test('apply and deactivate', () => {
    const plan = validPlan();

    plan.apply({ name: 'Enterprise', priceCents: 4990, billingInterval: 'yearly' });
    expect(plan.snapshot()).toMatchObject({
      name: 'Enterprise',
      priceCents: 4990,
      billingInterval: BillingInterval.Yearly,
      slug: 'pro',
    });

    plan.deactivate();
    expect(plan.snapshot().active).toBe(false);
  });

  test('a plan without gateway price cannot be sold', () => {
    const plan = validPlan();
    expect(() => plan.checkoutPriceId()).toThrow('plan has no gateway price configured');

    plan.apply({ gatewayPriceId: 'price_1' });
    expect(plan.checkoutPriceId()).toBe('price_1');
  });

  test('hasFeature reads truthy values only', () => {
    const plan = validPlan({
      features: { export: true, api: false, seats: 5, none: 0, tier: 'gold', off: 'false', nested: {}, empty: null },
    });

    const expected = {
      export: true,
      api: false,
      seats: true,
      none: false,
      tier: true,
      off: false,
      nested: true,
      empty: false,
      missing: false,
      toString: false,
    };
    for (const [feature, granted] of Object.entries(expected)) {
      expect([feature, plan.hasFeature(feature)]).toEqual([feature, granted]);
    }
  });
});

describe('Subscription', () => {
  test('lifecycle: checkout, activation, past due, payment and cancellation', () => {
    const sub = Subscription.startCheckout(1, 2, 'stripe', 'cus_1');
    expect(sub.status).toBe(SubscriptionStatus.Incomplete);
    expect(grantsAccess(sub.status)).toBe(false);
    expect(sub.gatewaySubscriptionId).toBeNull();

    sub.activate('sub_1');
    expect(sub.gatewaySubscriptionId).toBe('sub_1');
    expect(grantsAccess(sub.status)).toBe(true);

    sub.markPastDue();
    expect(grantsAccess(sub.status)).toBe(false);

    const start = new Date('2026-01-01T00:00:00Z');
    const end = new Date('2026-02-01T00:00:00Z');
    sub.confirmPayment(start, end);
    expect(sub.snapshot()).toMatchObject({
      status: SubscriptionStatus.Active,
      currentPeriodStart: start,
      currentPeriodEnd: end,
    });

    const first = new Date('2026-01-10T00:00:00Z');
    sub.cancel(first);
    sub.cancel(new Date('2026-01-11T00:00:00Z'));
    expect(sub.snapshot()).toMatchObject({ status: SubscriptionStatus.Canceled, canceledAt: first });
  });

  test('activation without a gateway reference keeps the pending one empty', () => {
    const sub = Subscription.startCheckout(1, 2, 'stripe', 'cus_1', 'cs_1');
    sub.activate();
    expect(sub.snapshot()).toMatchObject({ status: SubscriptionStatus.Active, checkoutSessionId: 'cs_1' });
    expect(sub.gatewaySubscriptionId).toBeNull();
  });

  test('syncFromGateway applies known statuses and rejects leaked gateway words', () => {
    const sub = Subscription.startCheckout(1, 2, 'stripe', 'cus_1');
    sub.activate('sub_1');

    sub.syncFromGateway(undefined, true);
    expect(sub.snapshot()).toMatchObject({ status: SubscriptionStatus.Active, cancelAtPeriodEnd: true });

    sub.syncFromGateway(SubscriptionStatus.PastDue, false);
    expect(sub.status).toBe(SubscriptionStatus.PastDue);

    expect(() => sub.syncFromGateway('unpaid', false)).toThrow(code(ExceptionCode.Validation));
    expect(sub.status).toBe(SubscriptionStatus.PastDue);
  });
});

describe('PaymentEvent', () => {
  test('payload defaults to an empty object and the outcome is tracked', () => {
    const event = PaymentEvent.create('stripe', 'evt_1', 'checkout_completed', undefined);
    expect(event.snapshot().payload).toEqual({});
    expect(PaymentEvent.create('stripe', 'evt_2', 'x', 'not json').snapshot().payload).toEqual({});
    expect(PaymentEvent.create('stripe', 'evt_3', 'x', '{"a":1}').snapshot().payload).toEqual({ a: 1 });

    event.markFailed('boom');
    expect(event.processed).toBe(false);
    expect(event.error).toBe('boom');

    event.markProcessed(new Date());
    expect(event.processed).toBe(true);
    expect(event.error).toBeNull();
    expect(event.snapshot().processedAt).toBeInstanceOf(Date);
  });
});
