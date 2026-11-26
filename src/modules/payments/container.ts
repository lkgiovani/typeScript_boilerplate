import { paymentsConfig } from '@config/payments';
import { createGateway, type Gateway } from '@modules/payments/infra/gatewayRegistry';
import { PLANS_DEPENDENCIES } from '@modules/plans/token';
import { container, instanceCachingFactory } from 'tsyringe';

// payments has no domain of its own: it provides the adapters of the ports declared by plans
// (plans/domain/providers/PaymentGateway.ts), selected by PAYMENT_GATEWAY.

const PAYMENTS_GATEWAY = Symbol.for('payments.Gateway');

// One instance serves both ports; it is built when the app starts (an unknown name stops the boot).
container.register<Gateway>(PAYMENTS_GATEWAY, {
  useFactory: instanceCachingFactory(() => createGateway(paymentsConfig)),
});

container.register(PLANS_DEPENDENCIES.PaymentGateway, { useToken: PAYMENTS_GATEWAY });
container.register(PLANS_DEPENDENCIES.WebhookParser, { useToken: PAYMENTS_GATEWAY });
