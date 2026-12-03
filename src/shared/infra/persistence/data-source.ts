import 'reflect-metadata';
import { DataSource, type EntitySchema } from 'typeorm';

interface DatabaseConfig {
  url: string;
  maxConnections: number;
  /** Encrypts the connection and verifies the server certificate. An `sslmode` in the URL takes precedence. */
  ssl: boolean;
}

/**
 * Entities are TypeORM `EntitySchema`s declared by each module (infra/persistence) and collected by the
 * container, so this file never imports a module.
 */
function createDataSource(config: DatabaseConfig, entities: EntitySchema[]): DataSource {
  return new DataSource({
    type: 'postgres',
    url: config.url,
    ssl: config.ssl ? { rejectUnauthorized: true } : false,
    synchronize: false, // Schema is managed by Flyway (see /migrations)
    logging: false,
    // BIGSERIAL ids and COUNT(*) come back as numbers instead of strings.
    parseInt8: true,
    entities,
    migrations: [],
    subscribers: [],
    extra: { max: config.maxConnections },
  });
}

export { createDataSource, type DatabaseConfig };
