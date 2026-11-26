import type {
  CreateUserInput,
  GetMeInput,
  GetUserInput,
  ProfileOutput,
  UpdateMeInput,
  UserOutput,
} from '@modules/users/application/usecases/DTOs/UserDTOs';
import { presentProfile, presentUserSummary } from '@modules/users/infra/http/presenters/userPresenter';
import type { createUserBody, updateMeBody, userIdParams } from '@modules/users/infra/http/schemas/userSchemas';
import type { UseCase } from '@shared/application/UseCase';
import { trace } from '@shared/infra/decorators/trace';
import { requirePrincipal } from '@shared/infra/http/auth/httpAuth';
import type { TypedRequest } from '@shared/infra/http/types';
import type { FastifyReply, FastifyRequest } from 'fastify';

/** Translates HTTP requests into users use case calls. */
class UserController {
  constructor(
    private readonly createUserUseCase: UseCase<CreateUserInput, UserOutput>,
    private readonly getUserUseCase: UseCase<GetUserInput, UserOutput>,
    private readonly getMeUseCase: UseCase<GetMeInput, ProfileOutput>,
    private readonly updateMeUseCase: UseCase<UpdateMeInput, ProfileOutput>,
  ) {}

  /** GET /api/users/me */
  @trace()
  async getMe(request: FastifyRequest, reply: FastifyReply) {
    const { userId } = requirePrincipal(request);
    return reply.send(presentProfile(await this.getMeUseCase.execute({ userId })));
  }

  /** PUT /api/users/me */
  @trace()
  async updateMe(request: TypedRequest<{ body: typeof updateMeBody }>, reply: FastifyReply) {
    const { userId } = requirePrincipal(request);
    const profile = await this.updateMeUseCase.execute({
      userId,
      name: request.body.name,
      imgUrl: request.body.img_url,
    });
    return reply.send(presentProfile(profile));
  }

  /** POST /api/users (admin) */
  @trace()
  async create(request: TypedRequest<{ body: typeof createUserBody }>, reply: FastifyReply) {
    const user = await this.createUserUseCase.execute({ name: request.body.name, email: request.body.email });
    return reply.status(201).send(presentUserSummary(user));
  }

  /** GET /api/users/:id (admin) */
  @trace()
  async getById(request: TypedRequest<{ params: typeof userIdParams }>, reply: FastifyReply) {
    return reply.send(presentUserSummary(await this.getUserUseCase.execute({ id: request.params.id })));
  }
}

export { UserController };
