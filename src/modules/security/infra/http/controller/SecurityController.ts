import type { UnblockUserInput } from '@modules/security/application/usecases/DTOs/SecurityDTOs';
import type { blockedUserParams } from '@modules/security/infra/http/schemas/securitySchemas';
import type { UseCase } from '@shared/application/UseCase';
import { trace } from '@shared/infra/decorators/trace';
import { requirePrincipal } from '@shared/infra/http/auth/httpAuth';
import type { TypedRequest } from '@shared/infra/http/types';
import type { FastifyReply } from 'fastify';

/** The administrative security endpoints. */
class SecurityController {
  constructor(private readonly unblockUserUseCase: UseCase<UnblockUserInput, void>) {}

  /** POST /api/security/users/:id/unblock (admin) */
  @trace()
  async unblockUser(request: TypedRequest<{ params: typeof blockedUserParams }>, reply: FastifyReply) {
    const principal = requirePrincipal(request);
    await this.unblockUserUseCase.execute({ userId: request.params.id, unblockedBy: principal.userId });
    return reply.send({ message: 'user unblocked' });
  }
}

export { SecurityController };
