import { describe, expect, test } from 'bun:test';
import { createGateway, GATEWAY_REGISTRY } from '@modules/payments/infra/gatewayRegistry';
import { MockPaymentGateway } from '@modules/payments/infra/mock/MockPaymentGateway';
import { StripeGateway } from '@modules/payments/infra/stripe/StripeGateway';
import { GatewayEventType } from '@modules/plans/domain/providers/PaymentGateway';
import { PLANS_DEPENDENCIES } from '@modules/plans/token';
import Stripe from 'stripe';
import { container } from '@/container';

const stripeConfig = { secretKey: '', webhookSecret: 'whsec_test_secret' };

describe('gateway registry', () => {
  test('knows stripe and mock', () => {
    expect(Object.keys(GATEWAY_REGISTRY).sort()).toEqual(['mock', 'stripe']);
  });

  test('builds the selected adapter only', () => {
    expect(createGateway({ gateway: 'stripe', stripe: stripeConfig })).toBeInstanceOf(StripeGateway);
    expect(createGateway({ gateway: 'mock', stripe: stripeConfig })).toBeInstanceOf(MockPaymentGateway);
  });

  test('an unknown gateway fails fast, naming the registered ones', () => {
    expect(() => createGateway({ gateway: 'bogus', stripe: stripeConfig })).toThrow(
      'payment gateway "bogus" not registered (registered: mock, stripe)',
    );
    expect(() => createGateway({ gateway: 'toString', stripe: stripeConfig })).toThrow('not registered');
  });

  test('the container serves the same instance for both plans ports', () => {
    const gateway = container.resolve<object>(PLANS_DEPENDENCIES.PaymentGateway);
    expect(container.resolve<object>(PLANS_DEPENDENCIES.WebhookParser)).toBe(gateway);
    expect(gateway).toBeInstanceOf(MockPaymentGateway); // PAYMENT_GATEWAY=mock in test/setup.ts
  });
});

describe('StripeGateway', () => {
  test('starts without credentials (the client is built on first use)', () => {
    const gateway = new StripeGateway(stripeConfig);
    expect(gateway.name).toBe('stripe');
    expect(gateway.signatureHeader).toBe('Stripe-Signature');
  });

  test('parseEvent verifies the Stripe-Signature over the raw body and maps the event', async () => {
    const gateway = new StripeGateway(stripeConfig);
    const payload = JSON.stringify({
      id: 'evt_signed',
      object: 'event',
      type: 'customer.subscription.deleted',
      data: { object: { id: 'sub_1' } },
    });
    const signature = await Stripe.webhooks.generateTestHeaderStringAsync({
      payload,
      secret: stripeConfig.webhookSecret,
    });

    const event = await gateway.parseEvent(new TextEncoder().encode(payload), signature);

    expect(event).toMatchObject({
      type: GatewayEventType.SubscriptionCanceled,
      gatewayEventId: 'evt_signed',
      gatewaySubscriptionRef: 'sub_1',
    });
  });

  test('parseEvent rejects a forged signature and a tampered body', async () => {
    const gateway = new StripeGateway(stripeConfig);
    const payload = JSON.stringify({ id: 'evt_1', type: 'invoice.paid', data: { object: {} } });
    const signature = await Stripe.webhooks.generateTestHeaderStringAsync({
      payload,
      secret: stripeConfig.webhookSecret,
    });

    await expect(gateway.parseEvent(new TextEncoder().encode(payload), 't=1,v1=forged')).rejects.toThrow();
    await expect(gateway.parseEvent(new TextEncoder().encode(`${payload} `), signature)).rejects.toThrow();
  });

  test('parseEvent refuses everything when no webhook secret is configured', async () => {
    const gateway = new StripeGateway({ ...stripeConfig, webhookSecret: '' });
    const payload = JSON.stringify({ id: 'evt_1', type: 'invoice.paid', data: { object: {} } });
    const signature = await Stripe.webhooks.generateTestHeaderStringAsync({ payload, secret: 'whsec_any' });

    await expect(gateway.parseEvent(new TextEncoder().encode(payload), signature)).rejects.toThrow(
      'invalid webhook signature',
    );
  });
});

describe('MockPaymentGateway', () => {
  test('records calls, scripts results and rejects webhooks until programmed', async () => {
    const gateway = new MockPaymentGateway();
    gateway.nextCheckoutSessionId = 'cs_custom';

    expect(await gateway.createCustomer({ email: 'a@example.com', name: 'A' })).toBe('cus_mock_a@example.com');
    expect(
      (await gateway.createCheckoutSession({ customerId: 'c', priceId: 'p', successUrl: 's', cancelUrl: 'x' }))
        .sessionId,
    ).toBe('cs_custom');
    expect(
      (await gateway.createCheckoutSession({ customerId: 'c', priceId: 'p', successUrl: 's', cancelUrl: 'x' }))
        .sessionId,
    ).toBe('cs_mock_session_123');
    expect(gateway.calls.createCheckoutSession).toHaveLength(2);

    await expect(gateway.parseEvent(new Uint8Array([123, 125]), 'sig')).rejects.toThrow('not stubbed');

    gateway.failures.refundPayment = new Error('declined');
    await expect(gateway.refundPayment({ chargeId: 'ch_1', customerId: 'cus_1' })).rejects.toThrow('declined');
  });
});
