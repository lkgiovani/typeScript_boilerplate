import 'reflect-metadata';
import { DataSource, type EntitySchema } from 'typeorm';

interface DatabaseConfig {
  url: string;
  maxConnections: number;
}

/**
 * Entities are TypeORM `EntitySchema`s declared by each module (infra/persistence) and collected by the
 * container, so this file never imports a module.
 */
function createDataSource(config: DatabaseConfig, entities: EntitySchema[]): DataSource {
  return new DataSource({
    type: 'postgres',
    url: config.url,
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
