import type { BackgroundTasks } from '@shared/domain/providers/BackgroundTasks/BackgroundTasks';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';

/** Runs the tasks in this process, detached from the request that started them. */
class InProcessBackgroundTasks implements BackgroundTasks {
  private readonly pending = new Set<Promise<void>>();

  constructor(private readonly logger: LoggerProvider) {}

  run(name: string, task: () => Promise<void>): void {
    const running = Promise.resolve()
      .then(task)
      .catch(error => {
        this.logger.error('background task failed', { task: name, err: error });
      })
      .finally(() => {
        this.pending.delete(running);
      });

    this.pending.add(running);
  }

  async idle(): Promise<void> {
    while (this.pending.size > 0) await Promise.all(this.pending);
  }
}

export { InProcessBackgroundTasks };
