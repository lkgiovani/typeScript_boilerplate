import { describe, expect, test } from 'bun:test';
import { CheckReadinessUseCase } from '@modules/health/application/usecases/CheckReadinessUseCase';
import { HealthStatus } from '@modules/health/domain/enums/HealthStatus';
import { fakeCache } from '../../fakes';

describe('CheckReadinessUseCase', () => {
  test('reports each dependency without throwing when one is down', async () => {
    const useCase = new CheckReadinessUseCase({ ping: async () => false }, fakeCache(true));

    expect(await useCase.execute()).toEqual({
      status: HealthStatus.Unhealthy,
      components: {
        database: { status: HealthStatus.Unhealthy },
        cache: { status: HealthStatus.Healthy },
      },
    });
  });
});
