import { env } from '@config/env';

export const emailConfig = {
  smtpHost: env.SMTP_HOST,
  smtpPort: env.SMTP_PORT,
  smtpUser: env.SMTP_USER || undefined,
  smtpPassword: env.SMTP_PASSWORD || undefined,
  requireTls: env.SMTP_REQUIRE_TLS,
  fromAddress: env.EMAIL_FROM,
  fromName: env.EMAIL_FROM_NAME,
};
