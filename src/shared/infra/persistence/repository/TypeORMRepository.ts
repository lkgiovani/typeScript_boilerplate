import { fromTypeORM } from '@shared/infra/persistence/errors';
import { currentManager } from '@shared/infra/persistence/transaction';
import type { DataSource, EntitySchema, ObjectLiteral, QueryDeepPartialEntity, Repository } from 'typeorm';

/**
 * Base class for TypeORM adapters. It does not define the port: each module declares its own
 * repository interface in `domain/repositories` (intention-revealing methods) and the adapter extends
 * this class to get a transaction-aware repository and the driver error translation.
 */
abstract class TypeORMRepository<TRow extends ObjectLiteral> {
  protected constructor(
    private readonly dataSource: DataSource,
    private readonly entity: EntitySchema<TRow>,
    /** Name used in error messages ("User already exists"). */
    private readonly entityName: string,
  ) {}

  /** Repository bound to the transaction opened by `TxManager.withinTx`, or to the pool outside one. */
  protected get rows(): Repository<TRow> {
    return currentManager(this.dataSource).getRepository(this.entity);
  }

  /** Runs a query and translates driver errors (unique violation, FK...) into domain exceptions. */
  protected async query<T>(operation: (rows: Repository<TRow>) => Promise<T>): Promise<T> {
    try {
      return await operation(this.rows);
    } catch (error) {
      throw fromTypeORM(error, this.entityName);
    }
  }

  /** Inserts a row and returns its generated BIGSERIAL id. */
  protected insertReturningId(row: Partial<TRow>): Promise<number> {
    return this.query(async rows => {
      // QueryDeepPartialEntity rejects `unknown` (JSONB) columns; rows are plain values here.
      const result = await rows.insert(row as QueryDeepPartialEntity<TRow>);
      // TypeORM reports generated bigint ids as strings even with parseInt8.
      return Number(result.identifiers[0]?.id);
    });
  }

  /** Updates the row with the given id; false when no row matched. */
  protected updateById(id: number | string, changes: Partial<TRow>): Promise<boolean> {
    return this.query(async rows => {
      const result = await rows
        .createQueryBuilder()
        .update()
        .set(changes as QueryDeepPartialEntity<TRow>)
        .where('id = :id', { id })
        .execute();
      return (result.affected ?? 0) > 0;
    });
  }
}

export { TypeORMRepository };
