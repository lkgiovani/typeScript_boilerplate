import { context, type Span, SpanStatusCode, trace } from '@opentelemetry/api';
import { BaseException } from '@shared/domain/exceptions/BaseException';

const tracer = trace.getTracer('default');

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return typeof (value as PromiseLike<unknown> | null)?.then === 'function';
}

/** Marks the span as failed. Domain exceptions also set `error.type` to their code (e.g. NOT_FOUND). */
function recordError(span: Span, error: unknown): void {
  if (error instanceof BaseException) span.setAttribute('error.type', error.code);
  span.setStatus({ code: SpanStatusCode.ERROR, message: error instanceof Error ? error.message : String(error) });
  span.recordException(error instanceof Error ? error : String(error));
}

/** Runs `fn` inside a child span of the active context. Works for sync and async functions. */
function withSpan<T>(name: string, fn: () => T): T {
  const span = tracer.startSpan(name, {}, context.active());

  return context.with(trace.setSpan(context.active(), span), () => {
    try {
      const result = fn();

      if (isPromiseLike(result)) {
        return Promise.resolve(result)
          .then(
            value => {
              span.setStatus({ code: SpanStatusCode.OK });
              return value;
            },
            error => {
              recordError(span, error);
              throw error;
            },
          )
          .finally(() => span.end()) as T;
      }

      span.setStatus({ code: SpanStatusCode.OK });
      span.end();
      return result;
    } catch (error) {
      recordError(span, error);
      span.end();
      throw error;
    }
  });
}

export { withSpan };
