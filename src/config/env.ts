import { z } from 'zod';

const envSchema = z.object({
  // Application
  SERVICE_NAME: z.string().default('my-service'),
  LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
  NODE_ENV: z.enum(['dev', 'test', 'production']).default('dev'),
  VERSION: z.string().default('0.1.0'),
  PORT: z.coerce.number().default(3333),
  /** Public URL of the API, used to build the links sent by email. */
  APP_BASE_URL: z.url().default('http://localhost:3333'),

  // Database
  DATABASE_URL: z.string(),
  DATABASE_MAX_CONNECTIONS: z.coerce.number().int().positive().default(10),

  // Redis
  REDIS_HOST: z.string().default('localhost'),
  REDIS_PORT: z.coerce.number().default(6379),
  REDIS_PASSWORD: z.string().optional(),

  // JWT (access and refresh tokens use different keys)
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  JWT_ACCESS_EXPIRY_MIN: z.coerce.number().int().positive().default(15),
  JWT_REFRESH_EXPIRY_DAYS: z.coerce.number().int().positive().default(7),
  JWT_ISSUER: z.string().default('saas-boilerplate'),

  // Email / SMTP
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  EMAIL_FROM: z.email().default('noreply@example.com'),
  EMAIL_FROM_NAME: z.string().default('SaaS Boilerplate'),

  // Payments
  PAYMENT_GATEWAY: z.string().default('stripe'),
  STRIPE_SECRET_KEY: z.string().default(''),
  STRIPE_WEBHOOK_SECRET: z.string().default(''),

  // OpenTelemetry. The OTLP exporters (http/protobuf) read it straight from process.env; validated here only.
  OTEL_EXPORTER_OTLP_ENDPOINT: z.url().default('http://localhost:4318'),
});

const _env = envSchema.safeParse(process.env);

if (_env.success === false) {
  process.stderr.write(`Invalid environment variables: ${JSON.stringify(_env.error.issues, null, 2)}\n`);
  throw new Error('Invalid environment variables.');
}

export const env = _env.data;
