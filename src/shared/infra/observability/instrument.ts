import type { UseCase } from '@shared/application/UseCase';
import { BaseException } from '@shared/domain/exceptions/BaseException';
import { isReportable } from '@shared/domain/exceptions/guards';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';
import { withSpan } from './span';

/**
 * Decorates a use case with what the application layer must not know about: a span named after the
 * use case, error recording on it, and one outcome log line. Applied in each module's container.ts
 * (same as observability.Instrument in the Go boilerplate).
 *
 * Expected business rejections are logged here at warn. Unexpected (reportable) failures are left to
 * the boundary that owns the request (the HTTP error handler), so each error is logged exactly once.
 */
function instrument<Input, Output>(
  name: string,
  useCase: UseCase<Input, Output>,
  logger: LoggerProvider,
): UseCase<Input, Output> {
  return {
    execute: input =>
      withSpan(name, async () => {
        const start = performance.now();
        const durationMs = () => Math.round(performance.now() - start);

        try {
          const output = await useCase.execute(input);
          logger.debug('use case completed', { usecase: name, durationMs: durationMs() });
          return output;
        } catch (error) {
          if (!isReportable(error) && error instanceof BaseException) {
            logger.warn('use case rejected', {
              usecase: name,
              durationMs: durationMs(),
              code: error.code,
              reason: error.message,
            });
          }
          throw error;
        }
      }),
  };
}

export { instrument };
