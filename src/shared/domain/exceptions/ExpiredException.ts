import { ExceptionCode } from '../enums/ExceptionCode';
import { BaseException } from './BaseException';

class ExpiredException extends BaseException {
  constructor(message = 'Expired', metadata?: Record<string, unknown>) {
    super({ message, code: ExceptionCode.Expired, metadata });
  }
}

export { ExpiredException };
