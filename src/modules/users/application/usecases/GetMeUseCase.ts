import { toAccount } from '@modules/users/application/mappers/accountMapper';
import type { GetMeInput, ProfileOutput } from '@modules/users/application/usecases/DTOs/UserDTOs';
import type { UserRepository } from '@modules/users/domain/repositories/UserRepository';
import type { UseCase } from '@shared/application/UseCase';

/** Returns the profile of the authenticated user. */
class GetMeUseCase implements UseCase<GetMeInput, ProfileOutput> {
  constructor(private readonly users: UserRepository) {}

  async execute(input: GetMeInput): Promise<ProfileOutput> {
    return toAccount(await this.users.getById(input.userId));
  }
}

export { GetMeUseCase };
