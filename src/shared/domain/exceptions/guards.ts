import { ExceptionCode } from '../enums/ExceptionCode';
import { BaseException } from './BaseException';

function hasCode(error: unknown, code: ExceptionCode): error is BaseException {
  return error instanceof BaseException && error.code === code;
}

/** Tells "the thing does not exist" apart from an infrastructure failure. */
function isNotFound(error: unknown): error is BaseException {
  return hasCode(error, ExceptionCode.NotFound);
}

/** Unexpected failures (anything that is not a business rejection) must be logged at error level. */
function isReportable(error: unknown): boolean {
  return !(error instanceof BaseException) || error.reportable;
}

export { hasCode, isNotFound, isReportable };
