import { env } from '@config/env';

export const databaseConfig = {
  url: env.DATABASE_URL,
  maxConnections: env.DATABASE_MAX_CONNECTIONS,
  ssl: env.DATABASE_SSL,
};
