import type { CheckHealthOutput } from '@modules/health/application/usecases/DTOs/CheckHealthUseCaseDTO';
import { HealthStatus } from '@modules/health/domain/enums/HealthStatus';
import type { UseCase } from '@shared/application/UseCase';

class CheckHealthUseCase implements UseCase<void, CheckHealthOutput> {
  async execute(): Promise<CheckHealthOutput> {
    return {
      status: HealthStatus.Healthy,
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    };
  }
}

export { CheckHealthUseCase };
