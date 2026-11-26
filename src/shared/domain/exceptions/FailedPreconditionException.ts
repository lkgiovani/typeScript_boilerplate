import { ExceptionCode } from '../enums/ExceptionCode';
import { BaseException } from './BaseException';

class FailedPreconditionException extends BaseException {
  constructor(message = 'Failed precondition', metadata?: Record<string, unknown>) {
    super({ message, code: ExceptionCode.FailedPrecondition, metadata });
  }
}

export { FailedPreconditionException };
