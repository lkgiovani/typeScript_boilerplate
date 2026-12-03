import { MockPaymentGateway } from '@modules/payments/infra/mock/MockPaymentGateway';
import { type GatewayEvent, GatewayEventType } from '@modules/plans/domain/providers/PaymentGateway';
import { PLANS_DEPENDENCIES } from '@modules/plans/token';
import type { DataSource } from 'typeorm';
import { makeTestApp } from '../../support/app';

// HTTP harness for the plans module: real modules and SQL, fake auth (`x-test-user`), mock gateway named "stripe".

const admin = { 'x-test-user': '999', 'x-test-admin': 'true' };
const asUser = (id: number) => ({ 'x-test-user': String(id) });

function plansApp(dataSource: DataSource) {
  const gateway = new MockPaymentGateway('stripe');
  const { app, container, logger } = makeTestApp({
    dataSource,
    fakeAuth: true,
    register: child => {
      child.register(PLANS_DEPENDENCIES.PaymentGateway, { useValue: gateway });
      child.register(PLANS_DEPENDENCIES.WebhookParser, { useValue: gateway });
    },
  });
  type App = typeof app;

  const json = async <Body = Record<string, unknown>>(response: Awaited<ReturnType<App['inject']>>) => ({
    status: response.statusCode,
    body: response.json<Body>(),
  });

  return {
    app,
    container,
    gateway,
    logger,

    /** Creates a users row (subscriptions reference it) and returns its id. */
    createUser: async (email: string): Promise<number> => {
      const response = await app.inject({
        method: 'POST',
        url: '/api/users',
        headers: admin,
        payload: { name: email.split('@')[0], email },
      });
      if (response.statusCode !== 201) throw new Error(`create user: ${response.body}`);
      return response.json<{ id: number }>().id;
    },

    createPlan: async (body: Record<string, unknown>) =>
      json(
        await app.inject({
          method: 'POST',
          url: '/api/plans',
          headers: admin,
          payload: { name: 'Pro', slug: 'pro', price_cents: 2990, billing_interval: 'monthly', ...body },
        }),
      ),

    checkout: async (userId: number, planSlug: string) =>
      json(
        await app.inject({
          method: 'POST',
          url: '/api/subscriptions/checkout',
          headers: asUser(userId),
          payload: {
            plan_slug: planSlug,
            success_url: 'https://app.example.com/s',
            cancel_url: 'https://app.example.com/c',
          },
        }),
      ),

    /** Delivers a webhook whose signature the mock accepts and that it translates into `event`. */
    deliver: async (event: Partial<GatewayEvent> & Pick<GatewayEvent, 'type' | 'gatewayEventId'>) => {
      gateway.nextEvent = { cancelAtPeriodEnd: false, rawPayload: { id: event.gatewayEventId }, ...event };
      return app.inject({
        method: 'POST',
        url: '/api/webhooks/stripe',
        headers: { 'content-type': 'application/json', 'mock-signature': 'valid' },
        payload: JSON.stringify({ id: event.gatewayEventId }),
      });
    },

    /** Checkout + "checkout completed" webhook: the user ends with an active subscription. */
    subscribe: async (userId: number, planSlug: string, gatewaySubscriptionId = `sub_${userId}`) => {
      gateway.nextCheckoutSessionId = `cs_${userId}_${planSlug}`;
      const checkout = await app.inject({
        method: 'POST',
        url: '/api/subscriptions/checkout',
        headers: asUser(userId),
        payload: {
          plan_slug: planSlug,
          success_url: 'https://app.example.com/s',
          cancel_url: 'https://app.example.com/c',
        },
      });
      if (checkout.statusCode !== 200) throw new Error(`checkout: ${checkout.body}`);

      gateway.nextEvent = {
        type: GatewayEventType.CheckoutCompleted,
        gatewayEventId: `evt_checkout_${userId}_${planSlug}`,
        paymentSettled: true,
        gatewayCheckoutSessionRef: `cs_${userId}_${planSlug}`,
        gatewaySubscriptionRef: gatewaySubscriptionId,
        cancelAtPeriodEnd: false,
        rawPayload: {},
      };
      const webhook = await app.inject({
        method: 'POST',
        url: '/api/webhooks/stripe',
        headers: { 'mock-signature': 'valid' },
        payload: '{}',
      });
      if (webhook.statusCode !== 200) throw new Error(`webhook: ${webhook.body}`);
    },

    json,
  };
}

export { admin, asUser, plansApp };
