import { PlansErrors } from '@modules/plans/domain/errors';
import type { BillingCustomer } from '@modules/plans/domain/models/BillingCustomer';
import type { BillingCustomerRepository } from '@modules/plans/domain/repositories/BillingCustomerRepository';
import { trace } from '@shared/infra/decorators/trace';
import { TypeORMRepository } from '@shared/infra/persistence/repository/TypeORMRepository';
import type { DataSource } from 'typeorm';
import { BillingCustomerEntity, type BillingCustomerRow } from './PlansEntities';

class TypeORMBillingCustomerRepository
  extends TypeORMRepository<BillingCustomerRow>
  implements BillingCustomerRepository
{
  constructor(dataSource: DataSource) {
    super(dataSource, BillingCustomerEntity, 'BillingCustomer');
  }

  @trace('plans.BillingCustomerRepository.find')
  async find(userId: number, gatewayName: string): Promise<BillingCustomer> {
    const row = await this.query(repository => repository.findOneBy({ userId, gatewayName }));
    if (!row) throw PlansErrors.billingCustomerNotFound();
    return { userId: row.userId, gatewayName: row.gatewayName, gatewayCustomerId: row.gatewayCustomerId };
  }

  @trace('plans.BillingCustomerRepository.add')
  async add(customer: BillingCustomer): Promise<void> {
    await this.insertReturningId({ ...customer, createdAt: new Date() });
  }
}

export { TypeORMBillingCustomerRepository };
