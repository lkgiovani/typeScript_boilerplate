import { PlansErrors } from '@modules/plans/domain/errors';
import { type BillingInterval, Plan } from '@modules/plans/domain/models/Plan';
import type { PlanRepository } from '@modules/plans/domain/repositories/PlanRepository';
import { trace } from '@shared/infra/decorators/trace';
import type { PersistenceMapper } from '@shared/infra/persistence/mappers/PersistenceMapper';
import { TypeORMRepository } from '@shared/infra/persistence/repository/TypeORMRepository';
import type { DataSource, FindOptionsWhere } from 'typeorm';
import { PlanEntity, type PlanRow } from './PlansEntities';

const planMapper: PersistenceMapper<Plan, PlanRow> = {
  toDomain: row => Plan.restore({ ...row, billingInterval: row.billingInterval as BillingInterval }),
  toPersistence: plan => plan.snapshot(),
};

class TypeORMPlanRepository extends TypeORMRepository<PlanRow> implements PlanRepository {
  constructor(dataSource: DataSource) {
    super(dataSource, PlanEntity, 'Plan');
  }

  @trace('plans.PlanRepository.add')
  async add(plan: Plan): Promise<Plan> {
    const { id: _new, ...row } = planMapper.toPersistence(plan);
    const values = { ...row, updatedAt: row.updatedAt ?? row.createdAt };
    const id = await this.insertReturningId(values);
    return planMapper.toDomain({ ...values, id });
  }

  @trace('plans.PlanRepository.save')
  async save(plan: Plan): Promise<Plan> {
    const { id, createdAt, ...changes } = planMapper.toPersistence(plan);
    const values = { ...changes, updatedAt: new Date() };
    if (!(await this.updateById(id, values))) throw PlansErrors.planNotFound();
    return planMapper.toDomain({ ...values, id, createdAt });
  }

  @trace('plans.PlanRepository.getById')
  getById(id: number): Promise<Plan> {
    return this.first({ id });
  }

  @trace('plans.PlanRepository.getBySlug')
  getBySlug(slug: string): Promise<Plan> {
    return this.first({ slug });
  }

  @trace('plans.PlanRepository.listActive')
  async listActive(): Promise<Plan[]> {
    const rows = await this.query(repository =>
      repository.find({ where: { active: true }, order: { sortOrder: 'ASC', id: 'ASC' } }),
    );
    return rows.map(planMapper.toDomain);
  }

  private async first(where: FindOptionsWhere<PlanRow>): Promise<Plan> {
    const row = await this.query(repository => repository.findOneBy(where));
    if (!row) throw PlansErrors.planNotFound();
    return planMapper.toDomain(row);
  }
}

export { TypeORMPlanRepository };
