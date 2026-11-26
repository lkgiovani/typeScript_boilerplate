import { CheckHealthUseCase } from '@modules/health/application/usecases/CheckHealthUseCase';
import { CheckReadinessUseCase } from '@modules/health/application/usecases/CheckReadinessUseCase';
import type { CheckHealthOutput } from '@modules/health/application/usecases/DTOs/CheckHealthUseCaseDTO';
import type { CheckReadinessOutput } from '@modules/health/application/usecases/DTOs/CheckReadinessUseCaseDTO';
import type { HealthRepository } from '@modules/health/domain/repositories/HealthRepository';
import { HealthController } from '@modules/health/infra/http/controller/HealthController';
import { TypeORMHealthRepository } from '@modules/health/infra/persistence/typeOrm/TypeORMHealthRepository';
import { HEALTH_DEPENDENCIES } from '@modules/health/token';
import type { UseCase } from '@shared/application/UseCase';
import { useCaseProvider } from '@shared/container';
import type { CacheProvider } from '@shared/domain/providers/CacheProvider/CacheProvider';
import { SHARED_DEPENDENCIES } from '@shared/token';
import { container } from 'tsyringe';
import type { DataSource } from 'typeorm';

// Wiring of the module. Only this file knows the concrete classes; use cases stay framework-free.

container.register<HealthRepository>(HEALTH_DEPENDENCIES.HealthRepository, {
  useFactory: c => new TypeORMHealthRepository(c.resolve<DataSource>(SHARED_DEPENDENCIES.DataSource)),
});

container.register<UseCase<void, CheckHealthOutput>>(
  HEALTH_DEPENDENCIES.CheckHealthUseCase,
  useCaseProvider('health.check_health', () => new CheckHealthUseCase()),
);

container.register<UseCase<void, CheckReadinessOutput>>(
  HEALTH_DEPENDENCIES.CheckReadinessUseCase,
  useCaseProvider(
    'health.check_readiness',
    c =>
      new CheckReadinessUseCase(
        c.resolve<HealthRepository>(HEALTH_DEPENDENCIES.HealthRepository),
        c.resolve<CacheProvider>(SHARED_DEPENDENCIES.CacheProvider),
      ),
  ),
);

container.register<HealthController>(HEALTH_DEPENDENCIES.HealthController, {
  useFactory: c =>
    new HealthController(
      c.resolve<UseCase<void, CheckHealthOutput>>(HEALTH_DEPENDENCIES.CheckHealthUseCase),
      c.resolve<UseCase<void, CheckReadinessOutput>>(HEALTH_DEPENDENCIES.CheckReadinessUseCase),
    ),
});
