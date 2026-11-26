import type { BaseException } from '@shared/domain/exceptions/BaseException';
import { ConflictException } from '@shared/domain/exceptions/ConflictException';
import { InvalidArgumentException } from '@shared/domain/exceptions/InvalidArgumentException';
import { NotFoundException } from '@shared/domain/exceptions/NotFoundException';
import { PermissionDeniedException } from '@shared/domain/exceptions/PermissionDeniedException';
import { ResourceExhaustedException } from '@shared/domain/exceptions/ResourceExhaustedException';
import { UnauthenticatedException } from '@shared/domain/exceptions/UnauthenticatedException';
import { ValidationException } from '@shared/domain/exceptions/ValidationException';
import type { FastifyError } from 'fastify';
import type { ErrorExceptionMapper } from './ErrorExceptionMapper';

type HttpError = Error & { code?: string; statusCode?: number; validation?: FastifyError['validation'] };

const CODE_MAP: Record<string, (error: HttpError) => BaseException> = {
  FST_ERR_VALIDATION: error => {
    const details: Record<string, string> = {};
    if (Array.isArray(error.validation)) {
      for (const issue of error.validation) {
        const missingProperty =
          issue.params && typeof issue.params === 'object' && 'missingProperty' in issue.params
            ? String(issue.params.missingProperty)
            : undefined;
        const key = issue.instancePath || missingProperty || 'unknown';
        details[key] = issue.message ?? 'Invalid value';
      }
    }
    return new ValidationException('Validation failed', undefined, details);
  },
  FST_ERR_NOT_FOUND: () => new NotFoundException(),
  FST_ERR_BAD_URL: () => new InvalidArgumentException('Malformed request URL'),
};

// Client errors raised by Fastify itself or by plugins (rate-limit, jwt, body parser...) carry only a statusCode.
const STATUS_MAP: Record<number, (message: string) => BaseException> = {
  401: message => new UnauthenticatedException(message),
  403: message => new PermissionDeniedException(message),
  404: message => new NotFoundException(message),
  409: message => new ConflictException(message),
  429: message => new ResourceExhaustedException(message),
};

function isHttpError(error: unknown): error is HttpError {
  return error instanceof Error;
}

function isClientError(statusCode: number | undefined): statusCode is number {
  return statusCode !== undefined && statusCode >= 400 && statusCode < 500;
}

class FastifyExceptionMapper implements ErrorExceptionMapper {
  canHandle(error: unknown): boolean {
    if (!isHttpError(error)) return false;
    return (error.code !== undefined && Object.hasOwn(CODE_MAP, error.code)) || isClientError(error.statusCode);
  }

  toException(error: unknown): BaseException {
    const httpError = error as HttpError;

    const byCode = httpError.code && Object.hasOwn(CODE_MAP, httpError.code) ? CODE_MAP[httpError.code] : undefined;
    if (byCode) return byCode(httpError);

    const byStatus = httpError.statusCode ? STATUS_MAP[httpError.statusCode] : undefined;
    if (byStatus) return byStatus(httpError.message);

    return new InvalidArgumentException(httpError.message);
  }
}

export { FastifyExceptionMapper };
