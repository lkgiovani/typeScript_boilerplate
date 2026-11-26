import { toUserOutput } from '@modules/users/application/mappers/accountMapper';
import { ensureEmailAvailable } from '@modules/users/application/services/ensureEmailAvailable';
import type { CreateUserInput, UserOutput } from '@modules/users/application/usecases/DTOs/UserDTOs';
import { User } from '@modules/users/domain/models/User';
import type { UserRepository } from '@modules/users/domain/repositories/UserRepository';
import type { UseCase } from '@shared/application/UseCase';

/** Creates a user without credentials (administrative). */
class CreateUserUseCase implements UseCase<CreateUserInput, UserOutput> {
  constructor(private readonly users: UserRepository) {}

  async execute(input: CreateUserInput): Promise<UserOutput> {
    const user = User.create(input.name, input.email);
    await ensureEmailAvailable(this.users, input.email);
    return toUserOutput(await this.users.add(user));
  }
}

export { CreateUserUseCase };
