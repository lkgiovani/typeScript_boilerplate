import { PlansErrors } from '@modules/plans/domain/errors';
import {
  ENTITLED_STATUSES,
  OPEN_STATUSES,
  Subscription,
  type SubscriptionStatus,
} from '@modules/plans/domain/models/Subscription';
import type { SubscriptionRepository } from '@modules/plans/domain/repositories/SubscriptionRepository';
import type { BaseException } from '@shared/domain/exceptions/BaseException';
import { trace } from '@shared/infra/decorators/trace';
import type { PersistenceMapper } from '@shared/infra/persistence/mappers/PersistenceMapper';
import { TypeORMRepository } from '@shared/infra/persistence/repository/TypeORMRepository';
import { type DataSource, type FindOptionsWhere, In } from 'typeorm';
import { SubscriptionEntity, type SubscriptionRow } from './PlansEntities';

const subscriptionMapper: PersistenceMapper<Subscription, SubscriptionRow> = {
  toDomain: ({ gatewayCheckoutSessionId, ...row }) =>
    Subscription.restore({
      ...row,
      status: row.status as SubscriptionStatus,
      checkoutSessionId: gatewayCheckoutSessionId,
    }),
  toPersistence: subscription => {
    const { checkoutSessionId, ...snapshot } = subscription.snapshot();
    return { ...snapshot, gatewayCheckoutSessionId: checkoutSessionId };
  },
};

class TypeORMSubscriptionRepository extends TypeORMRepository<SubscriptionRow> implements SubscriptionRepository {
  constructor(dataSource: DataSource) {
    super(dataSource, SubscriptionEntity, 'Subscription');
  }

  @trace('plans.SubscriptionRepository.add')
  async add(subscription: Subscription): Promise<Subscription> {
    const { id: _new, ...row } = subscriptionMapper.toPersistence(subscription);
    const values = { ...row, updatedAt: row.updatedAt ?? row.createdAt };
    const id = await this.insertReturningId(values);
    return subscriptionMapper.toDomain({ ...values, id });
  }

  @trace('plans.SubscriptionRepository.save')
  async save(subscription: Subscription): Promise<Subscription> {
    const { id, createdAt, ...changes } = subscriptionMapper.toPersistence(subscription);
    const values = { ...changes, updatedAt: new Date() };
    if (!(await this.updateById(id, values))) throw PlansErrors.subscriptionNotFound();
    return subscriptionMapper.toDomain({ ...values, id, createdAt });
  }

  @trace('plans.SubscriptionRepository.getById')
  getById(id: number): Promise<Subscription> {
    return this.first({ id }, PlansErrors.subscriptionNotFound);
  }

  @trace('plans.SubscriptionRepository.getActiveByUserId')
  getActiveByUserId(userId: number): Promise<Subscription> {
    return this.first({ userId, status: In([...ENTITLED_STATUSES]) }, PlansErrors.activeSubscriptionNotFound);
  }

  @trace('plans.SubscriptionRepository.getOpenByUserId')
  getOpenByUserId(userId: number): Promise<Subscription> {
    return this.first({ userId, status: In([...OPEN_STATUSES]) }, PlansErrors.subscriptionNotFound);
  }

  @trace('plans.SubscriptionRepository.getByGatewaySubscriptionId')
  getByGatewaySubscriptionId(gatewayName: string, gatewaySubscriptionId: string): Promise<Subscription> {
    return this.first({ gatewayName, gatewaySubscriptionId }, PlansErrors.subscriptionNotFound);
  }

  @trace('plans.SubscriptionRepository.getByCheckoutSessionId')
  getByCheckoutSessionId(gatewayName: string, checkoutSessionId: string): Promise<Subscription> {
    return this.first({ gatewayName, gatewayCheckoutSessionId: checkoutSessionId }, PlansErrors.subscriptionNotFound);
  }

  @trace('plans.SubscriptionRepository.getOpenByGatewayCustomerId')
  getOpenByGatewayCustomerId(gatewayName: string, gatewayCustomerId: string): Promise<Subscription> {
    return this.first(
      { gatewayName, gatewayCustomerId, status: In([...OPEN_STATUSES]) },
      PlansErrors.subscriptionNotFound,
    );
  }

  private async first(where: FindOptionsWhere<SubscriptionRow>, notFound: () => BaseException): Promise<Subscription> {
    const row = await this.query(repository => repository.findOne({ where, order: { id: 'ASC' } }));
    if (!row) throw notFound();
    return subscriptionMapper.toDomain(row);
  }
}

export { TypeORMSubscriptionRepository };
