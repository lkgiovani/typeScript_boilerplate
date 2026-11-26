import { env } from '@config/env';

export const paymentsConfig = {
  /** Which adapter of modules/payments serves the billing operations and webhooks. */
  gateway: env.PAYMENT_GATEWAY,
  stripe: {
    secretKey: env.STRIPE_SECRET_KEY,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET,
  },
};
