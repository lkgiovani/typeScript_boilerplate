import { describe, expect, test } from 'bun:test';
import { mapEvent, mapSubscriptionStatus } from '@modules/payments/infra/stripe/eventMapper';
import { isSubscriptionStatus, SubscriptionStatus } from '@modules/plans/domain/models/Subscription';
import { GatewayEventType } from '@modules/plans/domain/providers/PaymentGateway';

const stripeEvent = (type: string, object: Record<string, unknown> = {}) => ({
  id: 'evt_123',
  type,
  data: { object },
});

describe('Stripe event mapper', () => {
  test.each([
    ['checkout.session.completed', GatewayEventType.CheckoutCompleted],
    ['checkout.session.async_payment_succeeded', GatewayEventType.CheckoutCompleted],
    ['checkout.session.expired', GatewayEventType.CheckoutExpired],
    ['invoice.paid', GatewayEventType.PaymentSucceeded],
    ['invoice.payment_failed', GatewayEventType.PaymentFailed],
    ['customer.subscription.updated', GatewayEventType.SubscriptionUpdated],
    ['customer.subscription.deleted', GatewayEventType.SubscriptionCanceled],
    ['some.unhandled.event', GatewayEventType.Unknown],
  ])('%s -> %s', (stripeType, canonical) => {
    const event = stripeEvent(stripeType);
    const mapped = mapEvent(event);

    expect(mapped.type).toBe(canonical);
    expect(mapped.gatewayEventId).toBe('evt_123');
    expect(mapped.rawPayload).toBe(event);
  });

  test('checkout completed carries the session, customer and subscription', () => {
    expect(
      mapEvent(stripeEvent('checkout.session.completed', { id: 'cs_1', customer: 'cus_1', subscription: 'sub_1' })),
    ).toMatchObject({
      gatewayCheckoutSessionRef: 'cs_1',
      gatewayCustomerRef: 'cus_1',
      gatewaySubscriptionRef: 'sub_1',
    });
  });

  test('a completed checkout counts as paid only with payment_status paid or no_payment_required', () => {
    const settled = (paymentStatus?: string) =>
      mapEvent(stripeEvent('checkout.session.completed', { id: 'cs_1', payment_status: paymentStatus })).paymentSettled;

    expect(settled('paid')).toBe(true);
    expect(settled('no_payment_required')).toBe(true);
    expect(settled('unpaid')).toBe(false);
    expect(settled(undefined)).toBe(false);
  });

  test('the event creation time is kept, to order deliveries', () => {
    expect(mapEvent({ ...stripeEvent('invoice.paid'), created: 1_700_000_000 }).occurredAt).toEqual(
      new Date(1_700_000_000_000),
    );
  });

  test('invoice paid carries period and amount, with the subscription at the top level or under parent (basil API)', () => {
    const legacy = mapEvent(
      stripeEvent('invoice.paid', {
        subscription: 'sub_1',
        period_start: 1_767_225_600,
        period_end: 1_769_904_000,
        amount_paid: 2990,
        currency: 'brl',
      }),
    );
    expect(legacy).toMatchObject({
      gatewaySubscriptionRef: 'sub_1',
      currentPeriodStart: new Date('2026-01-01T00:00:00Z'),
      currentPeriodEnd: new Date('2026-02-01T00:00:00Z'),
      amountCents: 2990,
      currency: 'brl',
    });

    const basil = mapEvent(
      stripeEvent('invoice.paid', { parent: { subscription_details: { subscription: 'sub_2' } } }),
    );
    expect(basil.gatewaySubscriptionRef).toBe('sub_2');
  });

  test('payment failed carries the failure reason', () => {
    const mapped = mapEvent(
      stripeEvent('invoice.payment_failed', {
        subscription: 'sub_1',
        last_finalization_error: { message: 'declined' },
      }),
    );
    expect(mapped).toMatchObject({ gatewaySubscriptionRef: 'sub_1', failureReason: 'declined' });
  });

  test('subscription updated carries the status in local terms', () => {
    const mapped = mapEvent(
      stripeEvent('customer.subscription.updated', { id: 'sub_1', status: 'unpaid', cancel_at_period_end: true }),
    );
    expect(mapped).toMatchObject({
      status: SubscriptionStatus.PastDue,
      cancelAtPeriodEnd: true,
      gatewaySubscriptionRef: 'sub_1',
    });
  });

  test('a malformed object does not break the mapper', () => {
    expect(mapEvent({ id: 'evt_1', type: 'invoice.paid', data: { object: 'garbage' } })).toMatchObject({
      type: GatewayEventType.PaymentSucceeded,
      gatewaySubscriptionRef: undefined,
    });
    expect(mapEvent({ id: 'evt_2', type: 'invoice.paid' }).type).toBe(GatewayEventType.PaymentSucceeded);
  });

  test.each([
    ['active', SubscriptionStatus.Active],
    ['trialing', SubscriptionStatus.Trialing],
    ['past_due', SubscriptionStatus.PastDue],
    ['unpaid', SubscriptionStatus.PastDue],
    ['paused', SubscriptionStatus.PastDue],
    ['canceled', SubscriptionStatus.Canceled],
    ['incomplete', SubscriptionStatus.Incomplete],
    ['incomplete_expired', SubscriptionStatus.Expired],
    ['something_new', undefined],
  ])('status %s -> %s', (stripeStatus, local) => {
    const mapped = mapSubscriptionStatus(stripeStatus);
    expect(mapped).toBe(local);
    if (mapped) expect(isSubscriptionStatus(mapped)).toBe(true);
  });
});
