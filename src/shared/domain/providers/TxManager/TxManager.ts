/**
 * Application-level unit of work.
 *
 * `withinTx` runs `work` inside a database transaction: every repository called while it runs takes
 * part in it, and a thrown error rolls everything back. Nested calls join the outer transaction.
 *
 * Only database writes belong inside `work`. Calls to external systems (payment gateway, SMTP) stay
 * outside, so a slow peer never holds a transaction open.
 */
interface TxManager {
  withinTx<T>(work: () => Promise<T>): Promise<T>;
}

export type { TxManager };
