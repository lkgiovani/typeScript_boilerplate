import { ExceptionCode } from '../enums/ExceptionCode';
import { BaseException } from './BaseException';

class InvalidArgumentException extends BaseException {
  constructor(message = 'Invalid argument', metadata?: Record<string, unknown>) {
    super({ message, code: ExceptionCode.InvalidArgument, metadata });
  }
}

export { InvalidArgumentException };
