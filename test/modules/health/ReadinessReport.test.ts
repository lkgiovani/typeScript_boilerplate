import { describe, expect, test } from 'bun:test';
import { HealthStatus } from '@modules/health/domain/enums/HealthStatus';
import { ReadinessReport } from '@modules/health/domain/models/ReadinessReport';

describe('ReadinessReport', () => {
  test('is ready when every component is healthy', () => {
    const report = ReadinessReport.fromChecks({ database: true, cache: true });

    expect(report.isReady).toBe(true);
    expect(report.status).toBe(HealthStatus.Healthy);
    expect(report.componentStatuses()).toEqual({ database: HealthStatus.Healthy, cache: HealthStatus.Healthy });
  });

  test('is not ready when any component is unhealthy', () => {
    const report = ReadinessReport.fromChecks({ database: false, cache: true });

    expect(report.isReady).toBe(false);
    expect(report.status).toBe(HealthStatus.Unhealthy);
    expect(report.componentStatuses().database).toBe(HealthStatus.Unhealthy);
  });
});
