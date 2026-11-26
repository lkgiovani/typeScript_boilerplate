import type { CheckHealthOutput } from '@modules/health/application/usecases/DTOs/CheckHealthUseCaseDTO';
import type { CheckReadinessOutput } from '@modules/health/application/usecases/DTOs/CheckReadinessUseCaseDTO';
import { HealthStatus } from '@modules/health/domain/enums/HealthStatus';
import type { HealthResponse, ReadinessResponse } from '@modules/health/infra/http/schemas/healthSchemas';

// The explicit return types tie the use case output to the HTTP schema: if one drifts, tsc fails.

function presentHealth(output: CheckHealthOutput): HealthResponse {
  return {
    status: output.status,
    timestamp: output.timestamp,
    uptime: output.uptime,
  };
}

function presentReadiness(output: CheckReadinessOutput): { statusCode: 200 | 503; body: ReadinessResponse } {
  return {
    statusCode: output.status === HealthStatus.Healthy ? 200 : 503,
    body: { status: output.status, components: output.components },
  };
}

export { presentHealth, presentReadiness };
