import { databaseConfig } from '@config/database';
import { emailConfig } from '@config/email';
import { loggerConfig } from '@config/logger';
import { cacheConfig } from '@config/redis';
import type { UseCase } from '@shared/application/UseCase';
import type { BackgroundTasks } from '@shared/domain/providers/BackgroundTasks/BackgroundTasks';
import type { CacheProvider } from '@shared/domain/providers/CacheProvider/CacheProvider';
import type { EmailProvider } from '@shared/domain/providers/EmailProvider/EmailProvider';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';
import type { TxManager } from '@shared/domain/providers/TxManager/TxManager';
import { instrument } from '@shared/infra/observability/instrument';
import { createDataSource } from '@shared/infra/persistence/data-source';
import { TypeORMTxManager } from '@shared/infra/persistence/transaction';
import { InProcessBackgroundTasks } from '@shared/infra/providers/BackgroundTasks/InProcessBackgroundTasks';
import { RedisCacheProvider } from '@shared/infra/providers/CacheProvider/RedisCacheProvider';
import { SmtpEmailProvider } from '@shared/infra/providers/EmailProvider/SmtpEmailProvider';
import { PinoLoggerProvider } from '@shared/infra/providers/LoggerProvider/PinoLoggerProvider';
import { SHARED_DEPENDENCIES } from '@shared/token';
import { container, type DependencyContainer, type FactoryProvider, instanceCachingFactory } from 'tsyringe';
import type { DataSource, EntitySchema } from 'typeorm';

container.register<CacheProvider>(SHARED_DEPENDENCIES.CacheProvider, {
  useFactory: instanceCachingFactory(() => new RedisCacheProvider(cacheConfig)),
});

container.register<LoggerProvider>(SHARED_DEPENDENCIES.Logger, {
  useFactory: instanceCachingFactory(() => PinoLoggerProvider.create(loggerConfig)),
});

// Resolved at startup, after every module registered its entities.
container.register<DataSource>(SHARED_DEPENDENCIES.DataSource, {
  useFactory: instanceCachingFactory(c =>
    createDataSource(databaseConfig, c.resolveAll<EntitySchema>(SHARED_DEPENDENCIES.EntitySchema)),
  ),
});

container.register<TxManager>(SHARED_DEPENDENCIES.TxManager, {
  useFactory: c => new TypeORMTxManager(c.resolve<DataSource>(SHARED_DEPENDENCIES.DataSource)),
});

container.register<EmailProvider>(SHARED_DEPENDENCIES.EmailProvider, {
  useFactory: instanceCachingFactory(() => new SmtpEmailProvider(emailConfig)),
});

container.register<BackgroundTasks>(SHARED_DEPENDENCIES.BackgroundTasks, {
  useFactory: instanceCachingFactory(
    c => new InProcessBackgroundTasks(c.resolve<LoggerProvider>(SHARED_DEPENDENCIES.Logger)),
  ),
});

/**
 * Registers a use case already wrapped by the observability decorator (span + outcome log), the
 * counterpart of wiring.UseCase in the Go boilerplate:
 *
 *   container.register(TOKEN, useCaseProvider('users.get_me', c => new GetMeUseCase(c.resolve(...))));
 */
function useCaseProvider<Input, Output>(
  name: string,
  build: (c: DependencyContainer) => UseCase<Input, Output>,
): FactoryProvider<UseCase<Input, Output>> {
  return {
    useFactory: c => instrument(name, build(c), c.resolve<LoggerProvider>(SHARED_DEPENDENCIES.Logger)),
  };
}

export { useCaseProvider };
