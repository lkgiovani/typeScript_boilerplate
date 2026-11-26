import type { BaseException } from '@shared/domain/exceptions/BaseException';

/** Translates errors coming from a framework/library into domain exceptions. */
interface ErrorExceptionMapper {
  canHandle(error: unknown): boolean;
  toException(error: unknown): BaseException;
}

export type { ErrorExceptionMapper };
