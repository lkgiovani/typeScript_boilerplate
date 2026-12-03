import { env } from '@config/env';

export const paymentsConfig = {
  /** Which adapter of modules/payments serves the billing operations and webhooks. */
  gateway: env.PAYMENT_GATEWAY,
  stripe: {
    secretKey: env.STRIPE_SECRET_KEY,
    webhookSecret: env.STRIPE_WEBHOOK_SECRET,
  },
  /** Origins a checkout or the billing portal may send the user back to. */
  allowedReturnOrigins:
    env.ALLOWED_RETURN_ORIGINS.length > 0 ? env.ALLOWED_RETURN_ORIGINS : [new URL(env.APP_BASE_URL).origin],
};
