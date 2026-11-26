// Defaults so src/config/env.ts validates without a .env file. Values from .env still win.
process.env.DATABASE_URL ??= 'postgres://postgres:postgres@localhost:5432/boilerplate_test';
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-with-at-least-32-chars';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-with-at-least-32-chars';
process.env.PAYMENT_GATEWAY ??= 'mock';
process.env.LOG_LEVEL ??= 'error';
