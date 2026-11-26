import { toUserOutput } from '@modules/users/application/mappers/accountMapper';
import type { GetUserInput, UserOutput } from '@modules/users/application/usecases/DTOs/UserDTOs';
import type { UserRepository } from '@modules/users/domain/repositories/UserRepository';
import type { UseCase } from '@shared/application/UseCase';

/** Returns the public summary of a user. */
class GetUserUseCase implements UseCase<GetUserInput, UserOutput> {
  constructor(private readonly users: UserRepository) {}

  async execute(input: GetUserInput): Promise<UserOutput> {
    return toUserOutput(await this.users.getById(input.id));
  }
}

export { GetUserUseCase };
