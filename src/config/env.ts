import { z } from 'zod';

/** An empty value (`VAR=` in .env or compose) means unset. */
const emptyAsUnset = (value: unknown) => (value === '' ? undefined : value);

/** `true` / `false` flag. Unset means "use the default of the environment" (see the transform below). */
const flag = z.preprocess(
  emptyAsUnset,
  z
    .enum(['true', 'false'])
    .optional()
    .transform(value => (value === undefined ? undefined : value === 'true')),
);

/** A positive integer with a default; empty means unset. */
const positiveInt = (fallback: number) =>
  z.preprocess(emptyAsUnset, z.coerce.number().int().positive().default(fallback));

/** Comma-separated list. Empty entries are dropped. */
const list = z
  .string()
  .default('')
  .transform(value =>
    value
      .split(',')
      .map(item => item.trim())
      .filter(item => item !== ''),
  );

const MIN_SECRET_LENGTH = 32;
const MIN_DISTINCT_CHARACTERS = 8;

/** The secrets shipped in documentation and examples. A deployment that still uses one is not protected. */
const KNOWN_PLACEHOLDER_SECRETS: ReadonlySet<string> = new Set([
  'change-me-access-secret-at-least-32-chars',
  'change-me-refresh-secret-at-least-32-chars',
  'test-access-secret-with-at-least-32-chars',
  'test-refresh-secret-with-at-least-32-chars',
  'access-secret-with-at-least-32-characters',
  'refresh-secret-with-at-least-32-characters',
]);

const PLACEHOLDER_PATTERN =
  /change[-_ ]?me|replace[-_ ]?me|placeholder|example|your[-_ ]?(jwt|secret|key)|secret[-_ ]?(key|here)|at[-_ ]least[-_ ]32|openssl rand/i;

/** Why a signing secret is not acceptable, or null when it is. Never returns the secret itself. */
function secretProblem(secret: string): string | null {
  if (secret.length < MIN_SECRET_LENGTH) return `must have at least ${MIN_SECRET_LENGTH} characters`;
  if (KNOWN_PLACEHOLDER_SECRETS.has(secret) || PLACEHOLDER_PATTERN.test(secret)) {
    return 'is a placeholder; generate a real one with: openssl rand -hex 32';
  }
  if (new Set(secret).size < MIN_DISTINCT_CHARACTERS)
    return 'is too repetitive; generate one with: openssl rand -hex 32';
  return null;
}

const jwtSecret = z.string().superRefine((secret, context) => {
  const problem = secretProblem(secret);
  if (problem) context.addIssue({ code: 'custom', message: problem });
});

/** A web origin (`scheme://host[:port]`), without path, query or wildcard. */
function isOrigin(value: string): boolean {
  try {
    return new URL(value).origin === value;
  } catch {
    return false;
  }
}

const origins = list.refine(values => values.every(isOrigin), {
  message: 'must be a comma-separated list of origins like https://app.example.com (no path, no wildcard)',
});

const envSchema = z
  .object({
    // Application
    SERVICE_NAME: z.string().default('my-service'),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    NODE_ENV: z.enum(['dev', 'test', 'production']).default('dev'),
    VERSION: z.string().default('0.1.0'),
    PORT: z.coerce.number().default(3333),
    /** Public URL of the API, used to build the links sent by email. */
    APP_BASE_URL: z.url().default('http://localhost:3333'),
    /** Serves the OpenAPI document and Swagger UI at /docs. Default: off in production. */
    DOCS_ENABLED: flag,

    // HTTP edge
    /** Proxies whose X-Forwarded-For is trusted (IPs or CIDRs). Empty = the socket address is the client. */
    TRUSTED_PROXIES: list,
    /** Origins allowed to call the API from a browser. Empty = no cross-origin access. */
    CORS_ALLOWED_ORIGINS: origins,
    /** Origins a checkout or billing portal may send the user back to. Empty = only APP_BASE_URL. */
    ALLOWED_RETURN_ORIGINS: origins,
    /** Requests per minute and per IP, on every route. */
    RATE_LIMIT_MAX: positiveInt(100),
    /** Requests per minute and per IP on the credential routes (login, register, password reset...). */
    RATE_LIMIT_AUTH_MAX: positiveInt(10),
    /** Attempts per 15 minutes on one account (login, password reset, verification email). */
    RATE_LIMIT_ACCOUNT_MAX: positiveInt(10),

    // Database
    DATABASE_URL: z.string(),
    DATABASE_MAX_CONNECTIONS: z.coerce.number().int().positive().default(10),
    /** TLS with certificate verification. Default: on in production. `sslmode` in DATABASE_URL wins. */
    DATABASE_SSL: flag,

    // Redis
    REDIS_HOST: z.string().default('localhost'),
    REDIS_PORT: z.coerce.number().default(6379),
    REDIS_PASSWORD: z.string().optional(),
    /** Default: on in production. */
    REDIS_TLS: flag,

    // JWT (access and refresh tokens use different keys)
    JWT_ACCESS_SECRET: jwtSecret,
    JWT_REFRESH_SECRET: jwtSecret,
    JWT_ACCESS_EXPIRY_MIN: z.coerce.number().int().positive().default(15),
    JWT_REFRESH_EXPIRY_DAYS: z.coerce.number().int().positive().default(7),
    JWT_ISSUER: z.string().default('saas-boilerplate'),

    // Accounts
    /** No session until the account email is confirmed. */
    REQUIRE_EMAIL_VERIFICATION: flag.transform(value => value ?? true),

    // Email / SMTP
    SMTP_HOST: z.string().default('localhost'),
    SMTP_PORT: z.coerce.number().int().positive().default(1025),
    SMTP_USER: z.string().optional(),
    SMTP_PASSWORD: z.string().optional(),
    /** Refuses to send over a connection that is not encrypted. Default: on in production. */
    SMTP_REQUIRE_TLS: flag,
    EMAIL_FROM: z.email().default('noreply@example.com'),
    EMAIL_FROM_NAME: z.string().default('SaaS Boilerplate'),

    // Payments
    PAYMENT_GATEWAY: z.string().default('stripe'),
    STRIPE_SECRET_KEY: z.string().default(''),
    STRIPE_WEBHOOK_SECRET: z.string().default(''),

    // OpenTelemetry. The OTLP exporters (http/protobuf) read it straight from process.env; validated here only.
    OTEL_EXPORTER_OTLP_ENDPOINT: z.url().default('http://localhost:4318'),
  })
  .superRefine((values, context) => {
    if (values.JWT_ACCESS_SECRET === values.JWT_REFRESH_SECRET) {
      context.addIssue({
        code: 'custom',
        path: ['JWT_REFRESH_SECRET'],
        message: 'must be different from JWT_ACCESS_SECRET',
      });
    }

    if (values.PAYMENT_GATEWAY === 'stripe') {
      for (const key of ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET'] as const) {
        if (values[key].trim() === '') {
          context.addIssue({ code: 'custom', path: [key], message: 'is required when PAYMENT_GATEWAY=stripe' });
        }
      }
    }

    if (values.NODE_ENV === 'production' && values.PAYMENT_GATEWAY === 'mock') {
      context.addIssue({
        code: 'custom',
        path: ['PAYMENT_GATEWAY'],
        message: 'the mock gateway accepts no real payment and is not allowed in production',
      });
    }
  })
  .transform(values => {
    const production = values.NODE_ENV === 'production';
    return {
      ...values,
      DOCS_ENABLED: values.DOCS_ENABLED ?? !production,
      DATABASE_SSL: values.DATABASE_SSL ?? production,
      REDIS_TLS: values.REDIS_TLS ?? production,
      SMTP_REQUIRE_TLS: values.SMTP_REQUIRE_TLS ?? production,
    };
  });

type Env = z.infer<typeof envSchema>;

/** Validates a set of environment variables. Exported so the rules can be tested without touching process.env. */
function parseEnv(source: Record<string, string | undefined>) {
  return envSchema.safeParse(source);
}

function loadEnv(): Env {
  const parsed = parseEnv(process.env);
  if (parsed.success) return parsed.data;

  // Only the variable name and the rule are printed: never the rejected value.
  const problems = parsed.error.issues.map(issue => `  ${issue.path.join('.') || '(env)'}: ${issue.message}`);
  process.stderr.write(`Invalid environment variables:\n${problems.join('\n')}\n`);
  throw new Error('Invalid environment variables.');
}

export const env = loadEnv();

export { type Env, parseEnv };
