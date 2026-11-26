import type { HealthRepository } from '@modules/health/domain/repositories/HealthRepository';
import { safe } from '@shared/infra/decorators/safe';
import { trace } from '@shared/infra/decorators/trace';
import type { DataSource } from 'typeorm';

class TypeORMHealthRepository implements HealthRepository {
  constructor(private readonly dataSource: DataSource) {}

  @trace()
  @safe(false)
  async ping(): Promise<boolean> {
    await this.dataSource.query('SELECT 1');
    return true;
  }
}

export { TypeORMHealthRepository };
