import { UnauthenticatedException } from '@shared/domain/exceptions/UnauthenticatedException';
import type { BackgroundTasks } from '@shared/domain/providers/BackgroundTasks/BackgroundTasks';
import type { CacheProvider } from '@shared/domain/providers/CacheProvider/CacheProvider';
import type { EmailMessage, EmailProvider } from '@shared/domain/providers/EmailProvider/EmailProvider';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';
import type { TxManager } from '@shared/domain/providers/TxManager/TxManager';
import type { Authenticator, Principal } from '@shared/infra/http/auth/httpAuth';
import type { FastifyRequest } from 'fastify';

function fakeCache(healthy = true): CacheProvider {
  const store = new Map<string, unknown>();
  const counters = new Map<string, { count: number; resetAt: number }>();

  return {
    save: async (key, value) => {
      store.set(key, value);
    },
    recover: async <T>(key: string) => (store.get(key) as T) ?? null,
    recoverUnsafe: async <T>(key: string) => (store.get(key) as T) ?? null,
    exists: async key => store.has(key),
    invalidate: async key => {
      store.delete(key);
    },
    increment: async (key, windowMs) => {
      if (!healthy) throw new Error('cache down');
      const now = Date.now();
      const current = counters.get(key);
      const counter = current && current.resetAt > now ? current : { count: 0, resetAt: now + windowMs };
      counter.count += 1;
      counters.set(key, counter);
      return { current: counter.count, ttlMs: counter.resetAt - now };
    },
    ping: async () => healthy,
  };
}

type LoggedEntry = { message: string | Error; meta?: Record<string, unknown> };

function fakeLogger(): LoggerProvider & { errors: LoggedEntry[]; warnings: LoggedEntry[] } {
  const errors: LoggedEntry[] = [];
  const warnings: LoggedEntry[] = [];

  const logger = {
    errors,
    warnings,
    info: () => {},
    warn: (message: string, meta?: Record<string, unknown>) => {
      warnings.push({ message, meta });
    },
    debug: () => {},
    error: (message: string | Error, meta?: Record<string, unknown>) => {
      errors.push({ message, meta });
    },
    child: () => logger,
    flush: async () => {},
  };

  return logger;
}

/** Runs the work without a transaction, for use case unit tests. */
const inlineTx: TxManager = { withinTx: work => work() };

/** Runs background tasks at once and lets the test wait for them (`idle`). */
function fakeBackgroundTasks(): BackgroundTasks & { failures: unknown[] } {
  const pending = new Set<Promise<void>>();
  const failures: unknown[] = [];
  return {
    failures,
    run: (_name, task) => {
      const running: Promise<void> = task()
        .catch(error => {
          failures.push(error);
        })
        .finally(() => pending.delete(running));
      pending.add(running);
    },
    idle: async () => {
      while (pending.size > 0) await Promise.all(pending);
    },
  };
}

function fakeEmail(failing = false): EmailProvider & { sent: EmailMessage[] } {
  const sent: EmailMessage[] = [];
  return {
    sent,
    send: async message => {
      if (failing) throw new Error('smtp down');
      sent.push(message);
    },
  };
}

/**
 * Authenticator for HTTP tests of modules that only consume the auth contract:
 * `x-test-user: <id>` authenticates the request, `x-test-admin: true` makes the caller an admin.
 */
function fakeAuthenticator(): Authenticator {
  const principalFrom = (request: FastifyRequest): Principal | null => {
    const header = request.headers['x-test-user'];
    if (typeof header !== 'string') return null;
    return {
      userId: Number(header),
      email: `user${header}@example.com`,
      admin: request.headers['x-test-admin'] === 'true',
      tokenId: `token-${header}`,
      tokenExpiresAt: new Date(Date.now() + 15 * 60_000),
    };
  };

  return {
    required: async request => {
      const principal = principalFrom(request);
      if (!principal) throw new UnauthenticatedException('missing authentication token');
      request.principal = principal;
    },
    optional: async request => {
      request.principal = principalFrom(request);
    },
  };
}

export { fakeAuthenticator, fakeBackgroundTasks, fakeCache, fakeEmail, fakeLogger, inlineTx };
