import type { HealthStatus } from '@modules/health/domain/enums/HealthStatus';

interface ComponentHealth {
  status: HealthStatus;
}

interface CheckReadinessOutput {
  status: HealthStatus;
  components: Record<string, ComponentHealth>;
}

export type { CheckReadinessOutput, ComponentHealth };
