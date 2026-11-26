import type { PaymentGateway, WebhookParser } from '@modules/plans/domain/providers/PaymentGateway';
import { MOCK_GATEWAY_NAME, MockPaymentGateway } from './mock/MockPaymentGateway';
import { STRIPE_GATEWAY_NAME, StripeGateway, type StripeGatewayConfig } from './stripe/StripeGateway';

/** What every adapter provides: the billing operations and the webhook parser of one gateway. */
type Gateway = PaymentGateway & WebhookParser;

interface PaymentsConfig {
  /** Name of the adapter to use (PAYMENT_GATEWAY). */
  gateway: string;
  stripe: StripeGatewayConfig;
}

type GatewayFactory = (config: PaymentsConfig) => Gateway;

/** Known adapters. Adding a gateway = one entry here + a new infra folder. */
const GATEWAY_REGISTRY: Readonly<Record<string, GatewayFactory>> = {
  [STRIPE_GATEWAY_NAME]: config => new StripeGateway(config.stripe),
  // No credentials needed: for tests and local development. It accepts no webhook until programmed.
  [MOCK_GATEWAY_NAME]: () => new MockPaymentGateway(),
};

/** Builds only the selected adapter. Unknown names fail fast, listing the registered ones. */
function createGateway(config: PaymentsConfig, registry = GATEWAY_REGISTRY): Gateway {
  const factory = Object.hasOwn(registry, config.gateway) ? registry[config.gateway] : undefined;
  if (!factory) {
    const registered = Object.keys(registry).sort().join(', ');
    throw new Error(`payment gateway "${config.gateway}" not registered (registered: ${registered})`);
  }
  return factory(config);
}

export { createGateway, GATEWAY_REGISTRY, type Gateway, type PaymentsConfig };
