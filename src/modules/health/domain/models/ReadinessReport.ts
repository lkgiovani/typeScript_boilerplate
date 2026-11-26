import { HealthStatus } from '@modules/health/domain/enums/HealthStatus';

type ComponentChecks = Readonly<Record<string, boolean>>;

/** Result of checking every dependency the service needs to accept traffic. */
class ReadinessReport {
  private constructor(private readonly components: ReadonlyMap<string, HealthStatus>) {}

  static fromChecks(checks: ComponentChecks): ReadinessReport {
    const components = new Map<string, HealthStatus>();

    for (const [name, isHealthy] of Object.entries(checks)) {
      components.set(name, isHealthy ? HealthStatus.Healthy : HealthStatus.Unhealthy);
    }

    return new ReadinessReport(components);
  }

  get isReady(): boolean {
    return [...this.components.values()].every(status => status === HealthStatus.Healthy);
  }

  get status(): HealthStatus {
    return this.isReady ? HealthStatus.Healthy : HealthStatus.Unhealthy;
  }

  componentStatuses(): Record<string, HealthStatus> {
    return Object.fromEntries(this.components);
  }
}

export { ReadinessReport };
