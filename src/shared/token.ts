const SHARED_DEPENDENCIES = {
  CacheProvider: Symbol.for('CacheProvider'),
  Logger: Symbol.for('Logger'),
  DataSource: Symbol.for('DataSource'),
  TxManager: Symbol.for('TxManager'),
  EmailProvider: Symbol.for('EmailProvider'),
  BackgroundTasks: Symbol.for('BackgroundTasks'),
  /** Implemented by the auth module (shared/infra/http/auth/httpAuth.ts). */
  Authenticator: Symbol.for('Authenticator'),
  /** Multi-registration: each module registers its TypeORM EntitySchemas under this token. */
  EntitySchema: Symbol.for('EntitySchema'),
} as const;

export { SHARED_DEPENDENCIES };
