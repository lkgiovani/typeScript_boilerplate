import { afterAll, beforeAll, beforeEach, describe, expect, test } from 'bun:test';
import { SubscriptionStatus } from '@modules/plans/domain/models/Subscription';
import { type FeatureGate, featureAccessOf } from '@modules/plans/infra/http/FeatureGate';
import { PLANS_DEPENDENCIES } from '@modules/plans/token';
import type { Authenticator } from '@shared/infra/http/auth/httpAuth';
import { SHARED_DEPENDENCIES } from '@shared/token';
import { startDatabase } from '../../support/app';
import type { TestDatabase } from '../../support/database';
import { admin, asUser, plansApp } from './httpSupport';

// Real Postgres (PGlite + /migrations) behind the real plans and users modules; mock gateway, fake auth.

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

describe('plan catalog', () => {
  test('an admin creates a plan for the active gateway', async () => {
    const { createPlan } = plansApp(db.dataSource);

    const { status, body } = await createPlan({
      currency: 'BRL',
      features: { api_access: true, export: true },
      gateway_price_id: 'price_test_123',
    });

    expect(status).toBe(201);
    expect(body).toMatchObject({
      id: 1,
      name: 'Pro',
      slug: 'pro',
      price_cents: 2990,
      currency: 'BRL',
      billing_interval: 'monthly',
      features: { api_access: true, export: true },
      active: true,
      sort_order: 0,
      gateway_price_id: 'price_test_123',
      gateway_name: 'stripe',
      created_at: expect.any(String),
    });
  });

  test('writes are administrative', async () => {
    const { app } = plansApp(db.dataSource);
    const payload = { name: 'Pro', slug: 'pro', billing_interval: 'monthly' };

    const anonymous = await app.inject({ method: 'POST', url: '/api/plans', payload });
    const user = await app.inject({ method: 'POST', url: '/api/plans', headers: asUser(1), payload });
    const update = await app.inject({ method: 'PUT', url: '/api/plans/1', headers: asUser(1), payload: {} });
    const remove = await app.inject({ method: 'DELETE', url: '/api/plans/1' });

    expect([anonymous.statusCode, user.statusCode, update.statusCode, remove.statusCode]).toEqual([401, 403, 403, 401]);
  });

  test('a duplicate slug is a conflict, not a 500', async () => {
    const { createPlan } = plansApp(db.dataSource);

    expect((await createPlan({})).status).toBe(201);
    const duplicate = await createPlan({});

    expect(duplicate.status).toBe(409);
    expect(duplicate.body).toMatchObject({ error: 'Conflict', message: 'Plan already exists' });
  });

  test('creation is validated by the domain', async () => {
    const { createPlan } = plansApp(db.dataSource);

    const interval = await createPlan({ billing_interval: 'weekly' });
    const features = await createPlan({ features: [1, 2] });

    expect(interval.status).toBe(400);
    expect(interval.body.message).toBe('billing_interval must be monthly, yearly, or lifetime');
    expect(features.status).toBe(400);
    expect(features.body.message).toBe('features must be a JSON object');
  });

  test('the public list has the active plans in catalog order', async () => {
    const { app, createPlan, json } = plansApp(db.dataSource);
    await createPlan({ name: 'Pro', slug: 'pro', sort_order: 2 });
    await createPlan({ name: 'Basic', slug: 'basic', sort_order: 1 });
    const legacy = await createPlan({ name: 'Legacy', slug: 'legacy', sort_order: 0 });

    const removed = await app.inject({ method: 'DELETE', url: `/api/plans/${legacy.body.id}`, headers: admin });
    const { status, body } = await json<Array<{ slug: string }>>(
      await app.inject({ method: 'GET', url: '/api/plans' }),
    );

    expect(removed.statusCode).toBe(204);
    expect(status).toBe(200);
    expect(body.map(plan => plan.slug)).toEqual(['basic', 'pro']);
  });

  test('get by slug', async () => {
    const { app, createPlan } = plansApp(db.dataSource);
    await createPlan({});

    const found = await app.inject({ method: 'GET', url: '/api/plans/pro' });
    const missing = await app.inject({ method: 'GET', url: '/api/plans/nope' });

    expect(found.statusCode).toBe(200);
    expect(found.json<unknown>()).toMatchObject({ slug: 'pro' });
    expect(missing.statusCode).toBe(404);
    expect(missing.json<unknown>()).toMatchObject({ message: 'Plan not found' });
  });

  test('updates follow the creation rules', async () => {
    const { app, createPlan, json } = plansApp(db.dataSource);
    const { body: plan } = await createPlan({});
    const update = (payload: Record<string, unknown>, id = plan.id) =>
      app.inject({ method: 'PUT', url: `/api/plans/${id}`, headers: admin, payload });

    expect((await update({ name: '' })).statusCode).toBe(400);
    expect((await update({ billing_interval: 'weekly' })).statusCode).toBe(400);
    expect((await update({ name: 'Basic Plus' }, 42)).statusCode).toBe(404);

    const { status, body } = await json(await update({ name: 'Basic Plus', price_cents: 4990, active: false }));
    expect(status).toBe(200);
    expect(body).toMatchObject({
      name: 'Basic Plus',
      price_cents: 4990,
      active: false,
      updated_at: expect.any(String),
    });
  });
});

describe('checkout', () => {
  test('returns the gateway session and records a pending subscription', async () => {
    const { createUser, createPlan, checkout, gateway } = plansApp(db.dataSource);
    const userId = await createUser('ana@example.com');
    await createPlan({ gateway_price_id: 'price_pro' });

    const { status, body } = await checkout(userId, 'pro');

    expect(status).toBe(200);
    expect(body).toEqual({
      session_id: 'cs_mock_session_123',
      session_url: 'https://checkout.example.com/mock/cs_mock_session_123',
    });
    expect(gateway.calls.createCheckoutSession).toEqual([
      {
        customerId: 'cus_mock_ana@example.com',
        priceId: 'price_pro',
        successUrl: 'https://app.example.com/s',
        cancelUrl: 'https://app.example.com/c',
      },
    ]);
    const rows = await db.dataSource.query(
      'SELECT status, gateway_name, gateway_customer_id, gateway_checkout_session_id FROM subscriptions',
    );
    expect(rows).toEqual([
      {
        status: 'incomplete',
        gateway_name: 'stripe',
        gateway_customer_id: 'cus_mock_ana@example.com',
        gateway_checkout_session_id: 'cs_mock_session_123',
      },
    ]);
  });

  test('reuses the gateway customer on the next checkout', async () => {
    const { createUser, createPlan, checkout, gateway } = plansApp(db.dataSource);
    const userId = await createUser('reuse@example.com');
    await createPlan({ slug: 'a', gateway_price_id: 'price_a' });
    await createPlan({ slug: 'b', gateway_price_id: 'price_b' });

    await checkout(userId, 'a');
    await checkout(userId, 'b');

    expect(gateway.calls.createCustomer).toHaveLength(1);
    const customers = await db.dataSource.query('SELECT user_id, gateway_name FROM billing_customers');
    expect(customers).toEqual([{ user_id: userId, gateway_name: 'stripe' }]);
  });

  test('rejects plans that cannot be sold, unknown plans and users already subscribed', async () => {
    const { createUser, createPlan, checkout, subscribe } = plansApp(db.dataSource);
    const userId = await createUser('ana@example.com');
    await createPlan({ slug: 'free' });
    await createPlan({ slug: 'pro', gateway_price_id: 'price_pro' });

    expect((await checkout(userId, 'free')).body).toMatchObject({
      status: 400,
      message: 'plan has no gateway price configured',
    });
    expect((await checkout(userId, 'nope')).status).toBe(404);

    await subscribe(userId, 'pro');
    expect((await checkout(userId, 'pro')).body).toMatchObject({
      status: 400,
      message: 'user already has an active subscription',
    });
  });

  test('requires authentication', async () => {
    const { app } = plansApp(db.dataSource);
    const response = await app.inject({
      method: 'POST',
      url: '/api/subscriptions/checkout',
      payload: { plan_slug: 'pro', success_url: 'https://app.example.com/s', cancel_url: 'https://app.example.com/c' },
    });
    expect(response.statusCode).toBe(401);
  });
});

describe('subscription of the authenticated user', () => {
  async function subscribed() {
    const harness = plansApp(db.dataSource);
    const userId = await harness.createUser('sub@example.com');
    await harness.createPlan({ gateway_price_id: 'price_pro', features: { export: true } });
    await harness.subscribe(userId, 'pro', 'sub_live');
    return { ...harness, userId };
  }

  test('GET /api/subscriptions/me returns it with its plan', async () => {
    const { app, json, userId } = await subscribed();

    const { status, body } = await json(
      await app.inject({ method: 'GET', url: '/api/subscriptions/me', headers: asUser(userId) }),
    );

    expect(status).toBe(200);
    expect(body).toMatchObject({
      user_id: userId,
      status: 'active',
      gateway_subscription_id: 'sub_live',
      gateway_name: 'stripe',
      cancel_at_period_end: false,
      plan: { slug: 'pro', features: { export: true } },
    });
  });

  test('without an active subscription it is 404', async () => {
    const { app, createUser } = plansApp(db.dataSource);
    const userId = await createUser('none@example.com');

    const response = await app.inject({ method: 'GET', url: '/api/subscriptions/me', headers: asUser(userId) });

    expect(response.statusCode).toBe(404);
    expect(response.json<unknown>()).toMatchObject({ message: 'Active subscription not found' });
  });

  test('cancel cancels at the gateway and locally', async () => {
    const { app, gateway, userId } = await subscribed();

    const response = await app.inject({ method: 'POST', url: '/api/subscriptions/cancel', headers: asUser(userId) });

    expect(response.statusCode).toBe(200);
    expect(response.json<unknown>()).toEqual({ message: 'subscription canceled' });
    expect(gateway.calls.cancelSubscription).toEqual(['sub_live']);
    const [row] = await db.dataSource.query('SELECT status, canceled_at FROM subscriptions');
    expect(row).toMatchObject({ status: SubscriptionStatus.Canceled, canceled_at: expect.any(Date) });

    const after = await app.inject({ method: 'GET', url: '/api/subscriptions/me', headers: asUser(userId) });
    expect(after.statusCode).toBe(404);
  });

  test('status comes live from the gateway', async () => {
    const { app, gateway, userId } = await subscribed();
    gateway.subscriptionStatus = {
      status: SubscriptionStatus.Active,
      currentPeriodStart: new Date('2026-01-01T00:00:00Z'),
      currentPeriodEnd: new Date('2026-02-01T00:00:00Z'),
      cancelAtPeriodEnd: true,
    };

    const response = await app.inject({ method: 'GET', url: '/api/subscriptions/me/status', headers: asUser(userId) });

    expect(response.statusCode).toBe(200);
    expect(response.json<unknown>()).toEqual({
      status: 'active',
      current_period_start: '2026-01-01T00:00:00.000Z',
      current_period_end: '2026-02-01T00:00:00.000Z',
      cancel_at_period_end: true,
    });
    expect(gateway.calls.getSubscriptionStatus).toEqual(['sub_live']);
  });

  test('payment method', async () => {
    const { app, gateway, userId, createUser } = await subscribed();
    const update = (headers: Record<string, string>, payload: Record<string, unknown>) =>
      app.inject({ method: 'POST', url: '/api/subscriptions/me/payment-method', headers, payload });

    const ok = await update(asUser(userId), { payment_method_id: 'pm_123' });
    expect(ok.statusCode).toBe(200);
    expect(ok.json<unknown>()).toEqual({ message: 'payment method updated' });
    expect(gateway.calls.updatePaymentMethod).toEqual([
      { customerId: 'cus_mock_sub@example.com', paymentMethodId: 'pm_123' },
    ]);

    expect((await update(asUser(userId), { payment_method_id: '' })).statusCode).toBe(400);
    const other = await createUser('other@example.com');
    expect((await update(asUser(other), { payment_method_id: 'pm_1' })).statusCode).toBe(404);
  });

  test('billing portal', async () => {
    const { app, gateway, userId } = await subscribed();
    const portal = (headers: Record<string, string>, payload: Record<string, unknown>) =>
      app.inject({ method: 'POST', url: '/api/subscriptions/me/portal', headers, payload });

    const ok = await portal(asUser(userId), { return_url: 'https://app.example.com/account' });
    expect(ok.statusCode).toBe(200);
    expect(ok.json<unknown>()).toEqual({ url: 'https://billing.example.com/mock/portal' });
    expect(gateway.calls.createBillingPortalSession).toEqual([
      { customerId: 'cus_mock_sub@example.com', returnUrl: 'https://app.example.com/account' },
    ]);

    expect((await portal(asUser(userId), { return_url: '' })).statusCode).toBe(400);
    expect((await portal({}, { return_url: 'x' })).statusCode).toBe(401);
  });

  test('refund is administrative', async () => {
    const { app, gateway, userId } = await subscribed();
    const refund = (headers: Record<string, string>, payload: Record<string, unknown>, id = 1) =>
      app.inject({ method: 'POST', url: `/api/subscriptions/${id}/refund`, headers, payload });

    const ok = await refund(admin, { charge_id: 'ch_1', amount_cents: 500, reason: 'requested_by_customer' });
    expect(ok.statusCode).toBe(200);
    expect(ok.json<unknown>()).toEqual({ refund_id: 're_mock_123', status: 'succeeded' });
    expect(gateway.calls.refundPayment).toEqual([
      { chargeId: 'ch_1', customerId: 'cus_mock_sub@example.com', amountCents: 500, reason: 'requested_by_customer' },
    ]);

    expect((await refund(asUser(userId), { charge_id: 'ch_1' })).statusCode).toBe(403);
    expect((await refund({}, { charge_id: 'ch_1' })).statusCode).toBe(401);
    expect((await refund(admin, { charge_id: '' })).statusCode).toBe(400);
    expect((await refund(admin, { charge_id: 'ch_1' }, 42)).statusCode).toBe(404);
  });

  test('a gateway failure is a reportable 500 with a safe message', async () => {
    const { app, gateway, logger, userId } = await subscribed();
    gateway.failures.createBillingPortalSession = new Error('stripe secret leaked here');

    const response = await app.inject({
      method: 'POST',
      url: '/api/subscriptions/me/portal',
      headers: asUser(userId),
      payload: { return_url: 'https://app.example.com/account' },
    });

    expect(response.statusCode).toBe(500);
    expect(response.json<unknown>()).toEqual({
      status: 500,
      error: 'Internal Server Error',
      message: 'failed to create billing portal session',
    });
    expect(logger.errors).toHaveLength(1);
  });
});

describe('feature gate', () => {
  test('lets through only users whose plan includes the feature', async () => {
    const harness = plansApp(db.dataSource);
    const { app, container } = harness;
    const gate = container.resolve<FeatureGate>(PLANS_DEPENDENCIES.FeatureGate);
    const auth = container.resolve<Authenticator>(SHARED_DEPENDENCIES.Authenticator);
    app.get('/reports/export', { onRequest: [auth.required, gate.requireFeature('export')] }, async request =>
      featureAccessOf(request),
    );
    app.get('/reports/api', { onRequest: [auth.required, gate.requireFeature('api')] }, async () => ({ ok: true }));

    const userId = await harness.createUser('gate@example.com');
    await harness.createPlan({ gateway_price_id: 'price_pro', features: { export: true } });

    const beforeSubscribing = await app.inject({ method: 'GET', url: '/reports/export', headers: asUser(userId) });
    expect(beforeSubscribing.statusCode).toBe(403);
    expect(beforeSubscribing.json<unknown>()).toMatchObject({ message: 'active subscription required' });

    await harness.subscribe(userId, 'pro');

    const granted = await app.inject({ method: 'GET', url: '/reports/export', headers: asUser(userId) });
    expect(granted.statusCode).toBe(200);
    expect(granted.json<unknown>()).toEqual({ subscriptionId: 1, planSlug: 'pro' });

    const notInPlan = await app.inject({ method: 'GET', url: '/reports/api', headers: asUser(userId) });
    expect(notInPlan.statusCode).toBe(403);
    expect(notInPlan.json<unknown>()).toMatchObject({ message: 'plan does not include feature: api' });

    expect((await app.inject({ method: 'GET', url: '/reports/export' })).statusCode).toBe(401);
  });
});
