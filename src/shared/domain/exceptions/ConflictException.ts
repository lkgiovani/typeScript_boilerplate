import { ExceptionCode } from '../enums/ExceptionCode';
import { BaseException } from './BaseException';

class ConflictException extends BaseException {
  constructor(message = 'Conflict', metadata?: Record<string, unknown>) {
    super({ message, code: ExceptionCode.Conflict, metadata });
  }
}

export { ConflictException };
