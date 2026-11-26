import { PlansErrors } from '@modules/plans/domain/errors';
import { PaymentEvent } from '@modules/plans/domain/models/PaymentEvent';
import type { PaymentEventRepository } from '@modules/plans/domain/repositories/PaymentEventRepository';
import { trace } from '@shared/infra/decorators/trace';
import type { PersistenceMapper } from '@shared/infra/persistence/mappers/PersistenceMapper';
import { TypeORMRepository } from '@shared/infra/persistence/repository/TypeORMRepository';
import type { DataSource, QueryDeepPartialEntity } from 'typeorm';
import { PaymentEventEntity, type PaymentEventRow } from './PlansEntities';

const paymentEventMapper: PersistenceMapper<PaymentEvent, PaymentEventRow> = {
  toDomain: row => PaymentEvent.restore(row),
  toPersistence: event => event.snapshot(),
};

class TypeORMPaymentEventRepository extends TypeORMRepository<PaymentEventRow> implements PaymentEventRepository {
  constructor(dataSource: DataSource) {
    super(dataSource, PaymentEventEntity, 'PaymentEvent');
  }

  @trace('plans.PaymentEventRepository.addIfAbsent')
  async addIfAbsent(event: PaymentEvent): Promise<void> {
    const { id: _new, ...row } = paymentEventMapper.toPersistence(event);
    // The unique index on (gateway_name, gateway_event_id) makes a second delivery of the same event a no-op.
    await this.query(repository =>
      repository
        .createQueryBuilder()
        .insert()
        .values(row as QueryDeepPartialEntity<PaymentEventRow>)
        .orIgnore()
        .execute(),
    );
  }

  @trace('plans.PaymentEventRepository.lockByGatewayEventId')
  lockByGatewayEventId(gatewayName: string, gatewayEventId: string): Promise<PaymentEvent> {
    return this.get(gatewayName, gatewayEventId, true);
  }

  @trace('plans.PaymentEventRepository.getByGatewayEventId')
  getByGatewayEventId(gatewayName: string, gatewayEventId: string): Promise<PaymentEvent> {
    return this.get(gatewayName, gatewayEventId, false);
  }

  @trace('plans.PaymentEventRepository.save')
  async save(event: PaymentEvent): Promise<void> {
    const { id, createdAt: _created, ...changes } = paymentEventMapper.toPersistence(event);
    if (!(await this.updateById(id, changes))) throw PlansErrors.paymentEventNotFound();
  }

  private async get(gatewayName: string, gatewayEventId: string, lock: boolean): Promise<PaymentEvent> {
    const row = await this.query(repository =>
      repository.findOne({
        where: { gatewayName, gatewayEventId },
        lock: lock ? { mode: 'pessimistic_write' } : undefined,
      }),
    );
    if (!row) throw PlansErrors.paymentEventNotFound();
    return paymentEventMapper.toDomain(row);
  }
}

export { TypeORMPaymentEventRepository };
