import { afterAll, beforeAll, describe, expect, test } from 'bun:test';
import { MockPaymentGateway } from '@modules/payments/infra/mock/MockPaymentGateway';
import { GatewayEventType } from '@modules/plans/domain/providers/PaymentGateway';
import { PLANS_DEPENDENCIES } from '@modules/plans/token';
import { makeTestApp, startDatabase } from '../support/app';
import type { TestDatabase } from '../support/database';

/**
 * The whole SaaS journey across modules, with the REAL auth module (JWT, refresh tokens, blacklist):
 * auth → users → security → plans → payments, on real SQL. Only Redis, SMTP and the gateway are fakes.
 */

let db: TestDatabase;

beforeAll(async () => {
  db = await startDatabase();
});

afterAll(async () => {
  await db.close();
});

describe('SaaS flow', () => {
  test('register → confirm email → admin creates a plan → checkout → webhook → subscribed → logout', async () => {
    const gateway = new MockPaymentGateway();
    const { app, email } = makeTestApp({
      dataSource: db.dataSource,
      register: child => {
        child.register(PLANS_DEPENDENCIES.PaymentGateway, { useValue: gateway });
        child.register(PLANS_DEPENDENCIES.WebhookParser, { useValue: gateway });
      },
    });
    const bearer = (token: string) => ({ authorization: `Bearer ${token}` });

    // 1. Sign up: account + confirmation email. No session until the email is confirmed.
    const registered = await app.inject({
      method: 'POST',
      url: '/auth/register',
      headers: { 'x-device-id': 'laptop' },
      payload: { name: 'Ada', email: 'ada@example.com', password: 'secret123' },
    });
    expect(registered.statusCode).toBe(201);
    expect(registered.json<{ user: { email_verified: boolean } }>().user.email_verified).toBe(false);
    expect(registered.json<object>()).not.toHaveProperty('token_pair');

    // 2. Confirm the email: the link opens a form, the form posts the token.
    const confirmUrl = new URL(email.sent.at(-1)?.data.confirmUrl ?? '');
    expect(confirmUrl.pathname).toBe('/auth/confirm-email');
    const page = await app.inject({ method: 'GET', url: `${confirmUrl.pathname}${confirmUrl.search}` });
    expect(page.statusCode).toBe(200);
    const confirmed = await app.inject({
      method: 'POST',
      url: '/auth/confirm-email',
      payload: { token: confirmUrl.searchParams.get('token') },
    });
    expect(confirmed.statusCode).toBe(200);

    // 3. Sign in.
    const login = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'ada@example.com', password: 'secret123' },
    });
    expect(login.statusCode).toBe(200);
    const ada = login.json<{ token_pair: { access_token: string } }>().token_pair.access_token;

    const me = await app.inject({ method: 'GET', url: '/api/users/me', headers: bearer(ada) });
    expect(me.json<unknown>()).toMatchObject({ email: 'ada@example.com', email_verified: true, admin: false });

    // 4. An administrator (promoted in the database: there is no API for that) creates a paid plan.
    await app.inject({
      method: 'POST',
      url: '/auth/register',
      payload: { name: 'Root', email: 'root@example.com', password: 'secret123' },
    });
    await db.dataSource.query("UPDATE users SET admin = true, email_verified = true WHERE email = 'root@example.com'");
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/auth/login',
      payload: { email: 'root@example.com', password: 'secret123' },
    });
    const root = adminLogin.json<{ token_pair: { access_token: string } }>().token_pair.access_token;

    const forbidden = await app.inject({
      method: 'POST',
      url: '/api/plans',
      headers: bearer(ada),
      payload: { name: 'Pro', slug: 'pro', billing_interval: 'monthly' },
    });
    expect(forbidden.statusCode).toBe(403);

    const plan = await app.inject({
      method: 'POST',
      url: '/api/plans',
      headers: bearer(root),
      payload: {
        name: 'Pro',
        slug: 'pro',
        price_cents: 2990,
        billing_interval: 'monthly',
        features: { reports: true },
        gateway_price_id: 'price_pro',
      },
    });
    expect(plan.statusCode).toBe(201);

    // 5. Ada opens a checkout; the subscription waits for the gateway.
    gateway.nextCheckoutSessionId = 'cs_ada';
    const checkout = await app.inject({
      method: 'POST',
      url: '/api/subscriptions/checkout',
      headers: bearer(ada),
      payload: {
        plan_slug: 'pro',
        success_url: 'https://app.example.com/ok',
        cancel_url: 'https://app.example.com/cancel',
      },
    });
    expect(checkout.statusCode).toBe(200);
    expect(checkout.json<unknown>()).toMatchObject({ session_id: 'cs_ada' });
    expect(gateway.calls.createCheckoutSession[0]).toMatchObject({ priceId: 'price_pro' });

    const pending = await app.inject({ method: 'GET', url: '/api/subscriptions/me', headers: bearer(ada) });
    expect(pending.statusCode).toBe(404);

    // 6. The gateway confirms the payment through the webhook.
    gateway.nextEvent = {
      type: GatewayEventType.CheckoutCompleted,
      gatewayEventId: 'evt_1',
      paymentSettled: true,
      gatewayCheckoutSessionRef: 'cs_ada',
      gatewayCustomerRef: 'cus_mock_ada@example.com',
      gatewaySubscriptionRef: 'sub_ada',
      cancelAtPeriodEnd: false,
      rawPayload: { id: 'evt_1' },
    };
    const webhook = await app.inject({
      method: 'POST',
      url: `/api/webhooks/${gateway.name}`,
      headers: { 'content-type': 'application/json', 'mock-signature': 'signed' },
      payload: '{"id":"evt_1"}',
    });
    expect(webhook.statusCode).toBe(200);
    expect(gateway.calls.parseEvent[0]).toEqual({ payload: '{"id":"evt_1"}', signature: 'signed' });

    const subscription = await app.inject({ method: 'GET', url: '/api/subscriptions/me', headers: bearer(ada) });
    expect(subscription.statusCode).toBe(200);
    expect(subscription.json<unknown>()).toMatchObject({
      status: 'active',
      gateway_subscription_id: 'sub_ada',
      plan: { slug: 'pro', features: { reports: true } },
    });

    // 7. Logging out revokes the access token immediately (blacklist), not only at expiry.
    const logout = await app.inject({ method: 'POST', url: '/auth/logout', headers: bearer(ada) });
    expect(logout.statusCode).toBe(200);

    const revoked = await app.inject({ method: 'GET', url: '/api/users/me', headers: bearer(ada) });
    expect(revoked.statusCode).toBe(401);
    expect(revoked.json<unknown>()).toMatchObject({ message: 'token has been revoked' });
  });
});
