import { randomBytes } from 'node:crypto';

// Defaults so src/config/env.ts validates without a .env file. Values from .env still win, except the
// JWT secrets: fresh random ones every run, so no test depends on (or accepts) a fixed placeholder.
process.env.DATABASE_URL ??= 'postgres://postgres:postgres@localhost:5432/boilerplate_test';
process.env.JWT_ACCESS_SECRET = randomBytes(32).toString('hex');
process.env.JWT_REFRESH_SECRET = randomBytes(32).toString('hex');
process.env.PAYMENT_GATEWAY ??= 'mock';
process.env.ALLOWED_RETURN_ORIGINS = 'https://app.example.com';
process.env.LOG_LEVEL ??= 'error';
