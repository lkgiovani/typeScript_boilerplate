import type { CheckHealthOutput } from '@modules/health/application/usecases/DTOs/CheckHealthUseCaseDTO';
import type { CheckReadinessOutput } from '@modules/health/application/usecases/DTOs/CheckReadinessUseCaseDTO';
import { presentHealth, presentReadiness } from '@modules/health/infra/http/presenters/healthPresenter';
import type { UseCase } from '@shared/application/UseCase';
import { trace } from '@shared/infra/decorators/trace';
import type { FastifyReply, FastifyRequest } from 'fastify';

class HealthController {
  constructor(
    private readonly checkHealthUseCase: UseCase<void, CheckHealthOutput>,
    private readonly checkReadinessUseCase: UseCase<void, CheckReadinessOutput>,
  ) {}

  @trace()
  async checkHealth(_request: FastifyRequest, reply: FastifyReply) {
    const output = await this.checkHealthUseCase.execute();
    return reply.status(200).send(presentHealth(output));
  }

  @trace()
  async checkReady(_request: FastifyRequest, reply: FastifyReply) {
    const { statusCode, body } = presentReadiness(await this.checkReadinessUseCase.execute());
    return reply.status(statusCode).send(body);
  }
}

export { HealthController };
