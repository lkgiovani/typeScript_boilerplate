// Keep this import first (see instrumentation.ts). Biome does not reorder side-effect imports.
import './instrumentation';

import { env } from '@config/env';
import type { BackgroundTasks } from '@shared/domain/providers/BackgroundTasks/BackgroundTasks';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';
import { SHARED_DEPENDENCIES } from '@shared/token';
import type { DataSource } from 'typeorm';
import { container } from '@/container';
import { shutdownInstrumentation } from '@/instrumentation';
import { buildApp } from '@/server';

async function bootstrap() {
  const logger = container.resolve<LoggerProvider>(SHARED_DEPENDENCIES.Logger);
  const dataSource = container.resolve<DataSource>(SHARED_DEPENDENCIES.DataSource);
  const background = container.resolve<BackgroundTasks>(SHARED_DEPENDENCIES.BackgroundTasks);
  const app = buildApp(container);

  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal}, shutting down`);
    await app.close();
    // Emails being sent when the signal arrived still need the database.
    await background.idle();
    if (dataSource.isInitialized) await dataSource.destroy();
    await shutdownInstrumentation();
    await logger.flush();
    process.exit(0);
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  try {
    await dataSource.initialize();
    await app.listen({ port: env.PORT, host: '0.0.0.0' });

    logger.info(`Server is running on port ${env.PORT}`);
  } catch (err) {
    logger.error('Failed to start the server', { err });
    await logger.flush();
    process.exit(1);
  }
}

bootstrap();
