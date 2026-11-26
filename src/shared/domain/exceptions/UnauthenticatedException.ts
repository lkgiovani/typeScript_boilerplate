import { ExceptionCode } from '../enums/ExceptionCode';
import { BaseException } from './BaseException';

class UnauthenticatedException extends BaseException {
  constructor(message = 'Unauthenticated', metadata?: Record<string, unknown>) {
    super({ message, code: ExceptionCode.Unauthenticated, metadata });
  }
}

export { UnauthenticatedException };
