import { ExceptionCode } from '../enums/ExceptionCode';
import { BaseException } from './BaseException';

class PermissionDeniedException extends BaseException {
  constructor(message = 'Permission denied', metadata?: Record<string, unknown>) {
    super({ message, code: ExceptionCode.PermissionDenied, metadata });
  }
}

export { PermissionDeniedException };
