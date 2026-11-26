import { toAccount } from '@modules/users/application/mappers/accountMapper';
import type { ProfileOutput, UpdateMeInput } from '@modules/users/application/usecases/DTOs/UserDTOs';
import type { UserRepository } from '@modules/users/domain/repositories/UserRepository';
import type { UseCase } from '@shared/application/UseCase';

/** Changes the profile of the authenticated user. */
class UpdateMeUseCase implements UseCase<UpdateMeInput, ProfileOutput> {
  constructor(private readonly users: UserRepository) {}

  async execute(input: UpdateMeInput): Promise<ProfileOutput> {
    const user = await this.users.getById(input.userId);
    user.updateProfile({ name: input.name, imgUrl: input.imgUrl });
    return toAccount(await this.users.save(user));
  }
}

export { UpdateMeUseCase };
