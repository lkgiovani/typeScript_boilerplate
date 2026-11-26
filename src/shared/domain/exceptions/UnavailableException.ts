import { ExceptionCode } from '../enums/ExceptionCode';
import { BaseException } from './BaseException';

class UnavailableException extends BaseException {
  constructor(message = 'Service unavailable', metadata?: Record<string, unknown>) {
    super({ message, code: ExceptionCode.Unavailable, metadata, reportable: true });
  }
}

export { UnavailableException };
