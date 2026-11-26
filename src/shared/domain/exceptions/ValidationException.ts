import { ExceptionCode } from '../enums/ExceptionCode';
import { BaseException } from './BaseException';

class ValidationException extends BaseException {
  readonly details?: Record<string, string>;

  constructor(message = 'Validation failed', metadata?: Record<string, unknown>, details?: Record<string, string>) {
    super({ message, code: ExceptionCode.Validation, metadata });
    this.details = details;
  }
}

export { ValidationException };
