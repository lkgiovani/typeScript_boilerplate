import { BaseException } from '@shared/domain/exceptions/BaseException';
import { ConflictException } from '@shared/domain/exceptions/ConflictException';
import { FailedPreconditionException } from '@shared/domain/exceptions/FailedPreconditionException';
import { InternalException } from '@shared/domain/exceptions/InternalException';
import { ValidationException } from '@shared/domain/exceptions/ValidationException';
import { QueryFailedError } from 'typeorm';

// Postgres SQLSTATE codes: https://www.postgresql.org/docs/current/errcodes-appendix.html
const PG_UNIQUE_VIOLATION = '23505';
const PG_FOREIGN_KEY_VIOLATION = '23503';
const PG_CHECK_VIOLATION = '23514';

/** SQLSTATE of a failed query, when the error came from Postgres. */
function sqlState(error: unknown): string | undefined {
  if (!(error instanceof QueryFailedError)) return undefined;
  const code = (error.driverError as { code?: unknown } | undefined)?.code;
  return typeof code === 'string' ? code : undefined;
}

function isUniqueViolation(error: unknown, constraint?: string): boolean {
  if (sqlState(error) !== PG_UNIQUE_VIOLATION) return false;
  if (!constraint) return true;
  return ((error as QueryFailedError).driverError as { constraint?: string }).constraint === constraint;
}

/**
 * Translates a TypeORM/driver error into a domain exception. `entityName` builds the message
 * ("User already exists"); the original error is kept as the cause for logs.
 */
function fromTypeORM(error: unknown, entityName: string): BaseException {
  if (error instanceof BaseException) return error;

  switch (sqlState(error)) {
    case PG_UNIQUE_VIOLATION:
      return new ConflictException(`${entityName} already exists`).withCause(error);
    case PG_FOREIGN_KEY_VIOLATION:
      return new FailedPreconditionException(`${entityName} references a missing row`).withCause(error);
    case PG_CHECK_VIOLATION:
      return new ValidationException(`${entityName} violates a check constraint`).withCause(error);
    default:
      return new InternalException(`db operation on ${entityName} failed`).withCause(error);
  }
}

export { fromTypeORM, isUniqueViolation, sqlState };
