import { ExceptionCode } from '../enums/ExceptionCode';
import { BaseException } from './BaseException';

/** Unexpected failure. Always reportable; attach the original error with `withCause`. */
class InternalException extends BaseException {
  constructor(message = 'Internal Server Error', metadata?: Record<string, unknown>) {
    super({ message, code: ExceptionCode.Internal, metadata, reportable: true });
  }
}

export { InternalException };
