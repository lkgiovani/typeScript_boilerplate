import { BaseException } from '@shared/domain/exceptions/BaseException';
import { InternalException } from '@shared/domain/exceptions/InternalException';
import type { ErrorExceptionMapper } from './ErrorExceptionMapper';

class ExceptionMapperChain {
  constructor(private readonly mappers: ErrorExceptionMapper[]) {}

  toException(error: unknown): BaseException {
    if (error instanceof BaseException) return error;

    const mapper = this.mappers.find(candidate => candidate.canHandle(error));
    if (mapper) return mapper.toException(error);

    // Unknown errors get a generic message; the original goes to the logs as the cause.
    return new InternalException().withCause(error);
  }
}

export { ExceptionMapperChain };
