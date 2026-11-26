import {
  ActivityReporterAdapter,
  BlockCheckerAdapter,
} from '@modules/security/application/providers/SecurityContractAdapters';
import { CheckBlockUseCase } from '@modules/security/application/usecases/CheckBlockUseCase';
import type {
  CheckBlockInput,
  CheckBlockOutput,
  RecordActivityInput,
  UnblockUserInput,
} from '@modules/security/application/usecases/DTOs/SecurityDTOs';
import { RecordActivityUseCase } from '@modules/security/application/usecases/RecordActivityUseCase';
import { UnblockUserUseCase } from '@modules/security/application/usecases/UnblockUserUseCase';
import type { ActivityReporter, BlockChecker } from '@modules/security/contract/SecurityContract';
import { Policy } from '@modules/security/domain/models/Policy';
import type { SecurityRepository } from '@modules/security/domain/repositories/SecurityRepository';
import { SecurityController } from '@modules/security/infra/http/controller/SecurityController';
import {
  SuspiciousActivityEntity,
  UserSecurityBlockEntity,
} from '@modules/security/infra/persistence/typeOrm/SecurityEntities';
import { TypeORMSecurityRepository } from '@modules/security/infra/persistence/typeOrm/TypeORMSecurityRepository';
import { SECURITY_DEPENDENCIES as SECURITY } from '@modules/security/token';
import type { UseCase } from '@shared/application/UseCase';
import { useCaseProvider } from '@shared/container';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';
import { SHARED_DEPENDENCIES } from '@shared/token';
import { container, type DependencyContainer } from 'tsyringe';
import type { DataSource, EntitySchema } from 'typeorm';

// Wiring of the module. Only this file knows the concrete classes; use cases stay framework-free.

container.register<EntitySchema>(SHARED_DEPENDENCIES.EntitySchema, { useValue: SuspiciousActivityEntity });
container.register<EntitySchema>(SHARED_DEPENDENCIES.EntitySchema, { useValue: UserSecurityBlockEntity });

container.register<SecurityRepository>(SECURITY.SecurityRepository, {
  useFactory: c => new TypeORMSecurityRepository(c.resolve<DataSource>(SHARED_DEPENDENCIES.DataSource)),
});

container.register<Policy>(SECURITY.Policy, { useValue: Policy.default() });

const logger = (c: DependencyContainer) => c.resolve<LoggerProvider>(SHARED_DEPENDENCIES.Logger);

container.register<UseCase<RecordActivityInput, void>>(
  SECURITY.RecordActivityUseCase,
  useCaseProvider(
    'security.record_activity',
    c => new RecordActivityUseCase(c.resolve(SECURITY.SecurityRepository), c.resolve(SECURITY.Policy), logger(c)),
  ),
);

container.register<UseCase<CheckBlockInput, CheckBlockOutput>>(
  SECURITY.CheckBlockUseCase,
  useCaseProvider(
    'security.check_block',
    c => new CheckBlockUseCase(c.resolve(SECURITY.SecurityRepository), logger(c)),
  ),
);

container.register<UseCase<UnblockUserInput, void>>(
  SECURITY.UnblockUserUseCase,
  useCaseProvider(
    'security.unblock_user',
    c => new UnblockUserUseCase(c.resolve(SECURITY.SecurityRepository), logger(c)),
  ),
);

// The module's public API (contract/SecurityContract.ts).
container.register<BlockChecker>(SECURITY.BlockChecker, {
  useFactory: c => new BlockCheckerAdapter(c.resolve(SECURITY.CheckBlockUseCase)),
});

container.register<ActivityReporter>(SECURITY.ActivityReporter, {
  useFactory: c => new ActivityReporterAdapter(c.resolve(SECURITY.RecordActivityUseCase)),
});

container.register<SecurityController>(SECURITY.SecurityController, {
  useFactory: c => new SecurityController(c.resolve(SECURITY.UnblockUserUseCase)),
});
