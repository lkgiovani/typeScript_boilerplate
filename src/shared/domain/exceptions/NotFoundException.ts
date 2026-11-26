import { ExceptionCode } from '../enums/ExceptionCode';
import { BaseException } from './BaseException';

class NotFoundException extends BaseException {
  constructor(message = 'Not found', metadata?: Record<string, unknown>) {
    super({ message, code: ExceptionCode.NotFound, metadata });
  }
}

export { NotFoundException };
