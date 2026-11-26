import { ExceptionCode } from '../enums/ExceptionCode';
import { BaseException } from './BaseException';

class ResourceExhaustedException extends BaseException {
  constructor(message = 'Too many requests', metadata?: Record<string, unknown>) {
    super({ message, code: ExceptionCode.ResourceExhausted, metadata });
  }
}

export { ResourceExhaustedException };
