import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { createDataSource } from '@shared/infra/persistence/data-source';
import type { DataSource, EntitySchema } from 'typeorm';

/**
 * Real Postgres (PGlite, compiled to WASM) for repository and HTTP tests, without Docker.
 * The schema comes from /migrations, applied in Flyway order, so tests exercise the real SQL.
 */

const MIGRATIONS_DIR = path.resolve(import.meta.dir, '..', '..', 'migrations');

interface TestDatabase {
  dataSource: DataSource;
  /** Empties every table and restarts the id sequences. */
  reset(): Promise<void>;
  close(): Promise<void>;
}

async function migrationFiles(): Promise<string[]> {
  const files: string[] = [];
  for await (const file of new Bun.Glob('V*__*.sql').scan({ cwd: MIGRATIONS_DIR })) files.push(file);

  const version = (file: string) => Number(file.slice(1, file.indexOf('__')));
  return files.sort((a, b) => version(a) - version(b));
}

async function listen(db: PGlite): Promise<{ server: PGLiteSocketServer; port: number }> {
  for (let attempt = 0; attempt < 10; attempt++) {
    const port = 20_000 + Math.floor(Math.random() * 40_000);
    const server = new PGLiteSocketServer({ db, port, host: '127.0.0.1', maxConnections: 1 });
    try {
      await server.start();
      return { server, port };
    } catch {
      // port taken, try another
    }
  }
  throw new Error('could not find a free port for the test database');
}

async function startTestDatabase(entities: EntitySchema[]): Promise<TestDatabase> {
  const db = await PGlite.create();
  for (const file of await migrationFiles()) {
    await db.exec(await Bun.file(path.join(MIGRATIONS_DIR, file)).text());
  }

  const { server, port } = await listen(db);

  // PGlite has a single session: one pooled connection keeps transactions isolated. It also makes a
  // repository that bypasses the open transaction deadlock instead of silently passing.
  const dataSource = createDataSource(
    { url: `postgres://postgres:postgres@127.0.0.1:${port}/postgres`, maxConnections: 1, ssl: false },
    entities,
  );
  await dataSource.initialize();

  const tables: Array<{ tablename: string }> = await dataSource.query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public'",
  );
  const truncate = `TRUNCATE ${tables.map(t => `"${t.tablename}"`).join(', ')} RESTART IDENTITY CASCADE`;

  return {
    dataSource,
    reset: async () => {
      await dataSource.query(truncate);
    },
    close: async () => {
      await dataSource.destroy();
      await server.stop();
      await db.close();
    },
  };
}

export { startTestDatabase, type TestDatabase };
