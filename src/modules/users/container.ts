import { AccountService } from '@modules/users/application/services/AccountService';
import { CreateUserUseCase } from '@modules/users/application/usecases/CreateUserUseCase';
import type {
  CreateUserInput,
  GetMeInput,
  GetUserInput,
  ProfileOutput,
  UpdateMeInput,
  UserOutput,
} from '@modules/users/application/usecases/DTOs/UserDTOs';
import { GetMeUseCase } from '@modules/users/application/usecases/GetMeUseCase';
import { GetUserUseCase } from '@modules/users/application/usecases/GetUserUseCase';
import { UpdateMeUseCase } from '@modules/users/application/usecases/UpdateMeUseCase';
import type { Accounts } from '@modules/users/contract/Accounts';
import type { PasswordHasher } from '@modules/users/domain/providers/PasswordHasher';
import type { UserRepository } from '@modules/users/domain/repositories/UserRepository';
import { UserController } from '@modules/users/infra/http/controller/UserController';
import { TypeORMUserRepository } from '@modules/users/infra/persistence/typeOrm/TypeORMUserRepository';
import { UserEntity } from '@modules/users/infra/persistence/typeOrm/UserEntity';
import { BcryptPasswordHasher } from '@modules/users/infra/providers/BcryptPasswordHasher';
import { USERS_DEPENDENCIES as USERS } from '@modules/users/token';
import type { UseCase } from '@shared/application/UseCase';
import { useCaseProvider } from '@shared/container';
import { SHARED_DEPENDENCIES } from '@shared/token';
import { container } from 'tsyringe';
import type { DataSource, EntitySchema } from 'typeorm';

// Wiring of the module. Only this file knows the concrete classes; use cases stay framework-free.

container.register<EntitySchema>(SHARED_DEPENDENCIES.EntitySchema, { useValue: UserEntity });

container.register<UserRepository>(USERS.UserRepository, {
  useFactory: c => new TypeORMUserRepository(c.resolve<DataSource>(SHARED_DEPENDENCIES.DataSource)),
});

container.register<PasswordHasher>(USERS.PasswordHasher, { useFactory: () => new BcryptPasswordHasher() });

// The module's public API (contract/Accounts.ts).
container.register<Accounts>(USERS.Accounts, {
  useFactory: c =>
    new AccountService(
      c.resolve<UserRepository>(USERS.UserRepository),
      c.resolve<PasswordHasher>(USERS.PasswordHasher),
    ),
});

container.register<UseCase<CreateUserInput, UserOutput>>(
  USERS.CreateUserUseCase,
  useCaseProvider('users.create_user', c => new CreateUserUseCase(c.resolve(USERS.UserRepository))),
);

container.register<UseCase<GetUserInput, UserOutput>>(
  USERS.GetUserUseCase,
  useCaseProvider('users.get_user', c => new GetUserUseCase(c.resolve(USERS.UserRepository))),
);

container.register<UseCase<GetMeInput, ProfileOutput>>(
  USERS.GetMeUseCase,
  useCaseProvider('users.get_me', c => new GetMeUseCase(c.resolve(USERS.UserRepository))),
);

container.register<UseCase<UpdateMeInput, ProfileOutput>>(
  USERS.UpdateMeUseCase,
  useCaseProvider('users.update_me', c => new UpdateMeUseCase(c.resolve(USERS.UserRepository))),
);

container.register<UserController>(USERS.UserController, {
  useFactory: c =>
    new UserController(
      c.resolve(USERS.CreateUserUseCase),
      c.resolve(USERS.GetUserUseCase),
      c.resolve(USERS.GetMeUseCase),
      c.resolve(USERS.UpdateMeUseCase),
    ),
});
