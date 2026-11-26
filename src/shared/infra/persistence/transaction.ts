import { AsyncLocalStorage } from 'node:async_hooks';
import type { TxManager } from '@shared/domain/providers/TxManager/TxManager';
import type { DataSource, EntityManager } from 'typeorm';

// The open transaction travels in async context, the TypeScript counterpart of Go's context.Context:
// repositories never receive it as a parameter.
const transactionStorage = new AsyncLocalStorage<EntityManager>();

/** The handle a repository must use: the transaction opened by `withinTx` when there is one, the pool otherwise. */
function currentManager(dataSource: DataSource): EntityManager {
  return transactionStorage.getStore() ?? dataSource.manager;
}

function inTransaction(): boolean {
  return transactionStorage.getStore() !== undefined;
}

class TypeORMTxManager implements TxManager {
  constructor(private readonly dataSource: DataSource) {}

  async withinTx<T>(work: () => Promise<T>): Promise<T> {
    if (inTransaction()) return work();
    return this.dataSource.transaction(manager => transactionStorage.run(manager, work));
  }
}

export { currentManager, inTransaction, TypeORMTxManager };
