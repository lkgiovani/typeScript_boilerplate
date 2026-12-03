import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { SubscriptionStatus } from '@modules/plans/domain/models/Subscription';
import { GatewayEventType } from '@modules/plans/domain/providers/PaymentGateway';
import { startDatabase } from '../../support/app';
import type { TestDatabase } from '../../support/database';
import { asUser, plansApp } from './httpSupport';

// POST /api/webhooks/:gateway against real Postgres. The mock gateway (named "stripe") stands in for the
// signature check and the translation of the gateway payload.

let db: TestDatabase;

beforeAll(async () => {
  db = await startDatabase();
});

afterAll(async () => {
  await db.close();
});

beforeEach(async () => {
  await db.reset();
});

const subscriptionRows = (): Promise<Array<Record<string, unknown>>> =>
  db.dataSource.query(
    'SELECT id, plan_id, status, gateway_subscription_id, current_period_end, cancel_at_period_end FROM subscriptions ORDER BY id',
  );

describe('webhook authentication', () => {
  test('missing signature, empty payload and invalid signature are bad requests', async () => {
    const { app } = plansApp(db.dataSource);
    const post = (headers: Record<string, string>, payload: string) =>
      app.inject({ method: 'POST', url: '/api/webhooks/stripe', headers, payload });

    const unsigned = await post({ 'content-type': 'application/json' }, '{"id":"evt"}');
    const empty = await post({ 'content-type': 'application/json', 'mock-signature': 'valid' }, '');
    const forged = await post({ 'content-type': 'application/json', 'mock-signature': 'forged' }, '{"id":"evt"}');

    expect(unsigned.statusCode).toBe(400);
    expect(unsigned.json<unknown>()).toMatchObject({ message: 'missing webhook signature header' });
    expect(empty.statusCode).toBe(400);
    expect(empty.json<unknown>()).toMatchObject({ message: 'empty webhook payload' });
    expect(forged.statusCode).toBe(400);
    expect(forged.json<unknown>()).toMatchObject({ message: 'invalid webhook signature' });
  });

  test('a gateway other than the active one is not registered', async () => {
    const { app } = plansApp(db.dataSource);

    const response = await app.inject({
      method: 'POST',
      url: '/api/webhooks/mercadopago',
      headers: { 'mock-signature': 'valid' },
      payload: '{}',
    });

    expect(response.statusCode).toBe(404);
    expect(response.json<unknown>()).toMatchObject({ message: 'payment gateway "mercadopago" not registered' });
  });

  test('the parser receives the raw body, byte for byte', async () => {
    const { deliver, gateway } = plansApp(db.dataSource);

    const response = await deliver({ type: GatewayEventType.Unknown, gatewayEventId: 'evt_raw' });

    expect(response.statusCode).toBe(200);
    expect(gateway.calls.parseEvent).toEqual([{ payload: '{"id":"evt_raw"}', signature: 'valid' }]);
  });
});

describe('webhook effects', () => {
  async function setup() {
    const harness = plansApp(db.dataSource);
    const userId = await harness.createUser('hook@example.com');
    await harness.createPlan({ slug: 'plan-a', gateway_price_id: 'price_a' });
    await harness.createPlan({ slug: 'plan-b', gateway_price_id: 'price_b' });
    return { ...harness, userId };
  }

  test('a second checkout closes the first; completion activates exactly the paid one', async () => {
    const { checkout, deliver, gateway, userId } = await setup();
    gateway.nextCheckoutSessionId = 'cs_a';
    await checkout(userId, 'plan-a');
    gateway.nextCheckoutSessionId = 'cs_b';
    await checkout(userId, 'plan-b');

    // The user pays the second session.
    const response = await deliver({
      type: GatewayEventType.CheckoutCompleted,
      paymentSettled: true,
      gatewayEventId: 'evt_paid_b',
      gatewayCustomerRef: 'cus_mock_hook@example.com',
      gatewaySubscriptionRef: 'sub_b',
      gatewayCheckoutSessionRef: 'cs_b',
    });

    expect(response.statusCode).toBe(200);
    expect(await subscriptionRows()).toMatchObject([
      { plan_id: 1, status: 'expired', gateway_subscription_id: null },
      { plan_id: 2, status: 'active', gateway_subscription_id: 'sub_b' },
    ]);
    expect(gateway.calls.expireCheckoutSession).toEqual(['cs_a']);
  });

  test('without a session reference the customer open checkout is activated', async () => {
    const { checkout, deliver, userId } = await setup();
    await checkout(userId, 'plan-a');

    await deliver({
      type: GatewayEventType.CheckoutCompleted,
      paymentSettled: true,
      gatewayEventId: 'evt_legacy',
      gatewayCustomerRef: 'cus_mock_hook@example.com',
      gatewaySubscriptionRef: 'sub_legacy',
    });

    expect(await subscriptionRows()).toMatchObject([{ status: 'active', gateway_subscription_id: 'sub_legacy' }]);
  });

  test('invoice failed / paid, subscription updated and canceled', async () => {
    const { subscribe, deliver, app, userId } = await setup();
    await subscribe(userId, 'plan-a', 'sub_live');

    await deliver({
      type: GatewayEventType.PaymentFailed,
      gatewayEventId: 'evt_failed',
      gatewaySubscriptionRef: 'sub_live',
    });
    expect((await subscriptionRows())[0]).toMatchObject({ status: SubscriptionStatus.PastDue });

    const periodEnd = new Date('2026-03-01T00:00:00Z');
    await deliver({
      type: GatewayEventType.PaymentSucceeded,
      gatewayEventId: 'evt_paid',
      gatewaySubscriptionRef: 'sub_live',
      currentPeriodStart: new Date('2026-02-01T00:00:00Z'),
      currentPeriodEnd: periodEnd,
    });
    const me = await app.inject({ method: 'GET', url: '/api/subscriptions/me', headers: asUser(userId) });
    expect(me.json<unknown>()).toMatchObject({ status: 'active', current_period_end: periodEnd.toISOString() });

    await deliver({
      type: GatewayEventType.SubscriptionUpdated,
      gatewayEventId: 'evt_updated',
      gatewaySubscriptionRef: 'sub_live',
      status: SubscriptionStatus.Trialing,
      cancelAtPeriodEnd: true,
    });
    expect((await subscriptionRows())[0]).toMatchObject({ status: 'trialing', cancel_at_period_end: true });

    await deliver({
      type: GatewayEventType.SubscriptionCanceled,
      gatewayEventId: 'evt_deleted',
      gatewaySubscriptionRef: 'sub_live',
    });
    expect((await subscriptionRows())[0]).toMatchObject({ status: 'canceled' });
  });

  test('a duplicate delivery is logged and applied once', async () => {
    const { checkout, deliver, userId } = await setup();
    await checkout(userId, 'plan-a');
    const event = {
      type: GatewayEventType.CheckoutCompleted,
      paymentSettled: true,
      gatewayEventId: 'evt_twice',
      gatewayCustomerRef: 'cus_mock_hook@example.com',
      gatewaySubscriptionRef: 'sub_once',
    };

    expect((await deliver(event)).statusCode).toBe(200);
    // Same event id, now pointing at another subscription: it must be ignored.
    expect((await deliver({ ...event, gatewaySubscriptionRef: 'sub_other' })).statusCode).toBe(200);

    const events = await db.dataSource.query(
      "SELECT gateway_name, event_type, processed, payload FROM payment_events WHERE gateway_event_id = 'evt_twice'",
    );
    expect(events).toEqual([
      { gateway_name: 'stripe', event_type: 'checkout_completed', processed: true, payload: { id: 'evt_twice' } },
    ]);
    expect((await subscriptionRows())[0]).toMatchObject({ gateway_subscription_id: 'sub_once' });
  });

  test('a failed event is recorded unprocessed and the gateway retry applies it', async () => {
    const { subscribe, deliver, userId } = await setup();
    await subscribe(userId, 'plan-a', 'sub_retry');

    // A status that leaked past the adapter is rejected by the domain: the handler fails.
    const failed = await deliver({
      type: GatewayEventType.SubscriptionUpdated,
      gatewayEventId: 'evt_retry',
      gatewaySubscriptionRef: 'sub_retry',
      status: 'unpaid' as SubscriptionStatus,
    });
    expect(failed.statusCode).toBeGreaterThanOrEqual(400);

    const [logged] = await db.dataSource.query(
      "SELECT processed, error FROM payment_events WHERE gateway_event_id = 'evt_retry'",
    );
    expect(logged).toEqual({ processed: false, error: 'unknown subscription status "unpaid"' });
    expect((await subscriptionRows())[0]).toMatchObject({ status: 'active' });

    // The gateway retries the same event id, now well-formed.
    const retried = await deliver({
      type: GatewayEventType.SubscriptionUpdated,
      gatewayEventId: 'evt_retry',
      gatewaySubscriptionRef: 'sub_retry',
      status: SubscriptionStatus.PastDue,
    });
    expect(retried.statusCode).toBe(200);
    expect((await subscriptionRows())[0]).toMatchObject({ status: 'past_due' });
    const [processed] = await db.dataSource.query(
      "SELECT processed, error FROM payment_events WHERE gateway_event_id = 'evt_retry'",
    );
    expect(processed).toEqual({ processed: true, error: null });
  });

  test('events about subscriptions unknown locally are acknowledged', async () => {
    const { deliver } = await setup();

    const response = await deliver({
      type: GatewayEventType.SubscriptionCanceled,
      gatewayEventId: 'evt_ghost',
      gatewaySubscriptionRef: 'sub_ghost',
    });

    expect(response.statusCode).toBe(200);
    const [logged] = await db.dataSource.query(
      "SELECT processed FROM payment_events WHERE gateway_event_id = 'evt_ghost'",
    );
    expect(logged).toEqual({ processed: true });
  });
});
