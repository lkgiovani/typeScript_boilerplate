import type { ExceptionCode } from '../enums/ExceptionCode';

interface BaseExceptionOptions {
  message: string;
  code: ExceptionCode;
  metadata?: Record<string, unknown>;
  /** Unexpected failures are logged at error level by the boundary; business rejections are not. */
  reportable?: boolean;
  cause?: unknown;
}

/**
 * The single error type of the domain: a transport-neutral code plus a message that is safe to show.
 * `metadata` and `cause` go to logs and spans only, never to the client.
 */
class BaseException extends Error {
  readonly code: ExceptionCode;
  readonly metadata?: Record<string, unknown>;
  readonly reportable: boolean;

  constructor({ message, code, metadata, reportable = false, cause }: BaseExceptionOptions) {
    super(message, cause === undefined ? undefined : { cause });
    this.name = this.constructor.name;
    this.code = code;
    this.metadata = metadata;
    this.reportable = reportable;
    Object.setPrototypeOf(this, new.target.prototype);
  }

  /** Attaches the underlying failure so whoever logs the exception can tell why it happened. */
  withCause(cause: unknown): this {
    this.cause = cause;
    return this;
  }
}

export { BaseException };
