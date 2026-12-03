/**
 * Runs work the caller must not wait for. Used where the response time would otherwise reveal what
 * happened (e.g. "forgot password" answers the same, and as fast, whether the account exists or not).
 */
interface BackgroundTasks {
  /** Starts `task` and returns at once. A failure is logged under `name`, never propagated. */
  run(name: string, task: () => Promise<void>): void;
  /** Resolves when every started task has finished. For shutdown and tests. */
  idle(): Promise<void>;
}

export type { BackgroundTasks };
