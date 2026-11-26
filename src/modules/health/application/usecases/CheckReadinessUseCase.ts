import type {
  CheckReadinessOutput,
  ComponentHealth,
} from '@modules/health/application/usecases/DTOs/CheckReadinessUseCaseDTO';
import { ReadinessReport } from '@modules/health/domain/models/ReadinessReport';
import type { HealthRepository } from '@modules/health/domain/repositories/HealthRepository';
import type { UseCase } from '@shared/application/UseCase';
import type { CacheProvider } from '@shared/domain/providers/CacheProvider/CacheProvider';

class CheckReadinessUseCase implements UseCase<void, CheckReadinessOutput> {
  constructor(
    private readonly healthRepository: HealthRepository,
    private readonly cacheProvider: CacheProvider,
  ) {}

  async execute(): Promise<CheckReadinessOutput> {
    const [database, cache] = await Promise.all([this.healthRepository.ping(), this.cacheProvider.ping()]);
    const report = ReadinessReport.fromChecks({ database, cache });

    const components: Record<string, ComponentHealth> = {};
    for (const [name, status] of Object.entries(report.componentStatuses())) {
      components[name] = { status };
    }

    return { status: report.status, components };
  }
}

export { CheckReadinessUseCase };
