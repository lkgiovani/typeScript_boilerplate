import { BcryptPasswordHasher } from '@modules/users/infra/providers/BcryptPasswordHasher';
import { USERS_DEPENDENCIES } from '@modules/users/token';
import { SHARED_DEPENDENCIES } from '@shared/token';
import type { DependencyContainer } from 'tsyringe';
import type { DataSource, EntitySchema } from 'typeorm';
import { container } from '@/container';
import { buildApp } from '@/server';
import { fakeAuthenticator, fakeCache, fakeEmail, fakeLogger } from '../fakes';
import { startTestDatabase, type TestDatabase } from './database';

/** Every EntitySchema the modules registered in the real container. */
function registeredEntities(): EntitySchema[] {
  return container.resolveAll<EntitySchema>(SHARED_DEPENDENCIES.EntitySchema);
}

function startDatabase(): Promise<TestDatabase> {
  return startTestDatabase(registeredEntities());
}

interface TestAppOptions {
  dataSource?: DataSource;
  /** Replace the real auth module with `fakeAuthenticator()` (header `x-test-user`). */
  fakeAuth?: boolean;
  /** Extra overrides, applied last. */
  register?: (child: DependencyContainer) => void;
}

/**
 * Builds the real app on a child container: real modules, fake infrastructure around them
 * (logger, cache, SMTP) and, when given, a PGlite-backed DataSource.
 */
function makeTestApp({ dataSource, fakeAuth = false, register }: TestAppOptions = {}) {
  const logger = fakeLogger();
  const cache = fakeCache();
  const email = fakeEmail();
  const child = container.createChildContainer();

  child.register(SHARED_DEPENDENCIES.Logger, { useValue: logger });
  child.register(SHARED_DEPENDENCIES.CacheProvider, { useValue: cache });
  child.register(SHARED_DEPENDENCIES.EmailProvider, { useValue: email });
  // Minimum bcrypt cost: hashing at cost 12 would dominate the test run.
  child.register(USERS_DEPENDENCIES.PasswordHasher, { useValue: new BcryptPasswordHasher(4) });
  if (dataSource) child.register(SHARED_DEPENDENCIES.DataSource, { useValue: dataSource });
  if (fakeAuth) child.register(SHARED_DEPENDENCIES.Authenticator, { useValue: fakeAuthenticator() });
  register?.(child);

  return { app: buildApp(child), container: child, logger, cache, email };
}

export { makeTestApp, startDatabase };
