import type { BaseException } from '@shared/domain/exceptions/BaseException';
import { NotFoundException } from '@shared/domain/exceptions/NotFoundException';
import { ValidationException } from '@shared/domain/exceptions/ValidationException';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';
import { ExceptionHttpMapper } from '@shared/infra/http/mappers/ExceptionHttpMapper';
import { ExceptionMapperChain } from '@shared/infra/http/mappers/exception-mappers/ExceptionMapperChain';
import { FastifyExceptionMapper } from '@shared/infra/http/mappers/exception-mappers/FastifyExceptionMapper';
import type { FastifyReply } from 'fastify';
import fp from 'fastify-plugin';

const exceptionMapper = new ExceptionMapperChain([new FastifyExceptionMapper()]);

function sendException(reply: FastifyReply, exception: BaseException) {
  const { status, error } = ExceptionHttpMapper.toHttp(exception.code);

  // Only the curated message goes out: metadata and cause stay in the logs.
  const body =
    exception instanceof ValidationException
      ? { status, error, message: exception.message, details: exception.details }
      : { status, error, message: exception.message };

  return reply.status(status).send(body);
}

function errorHandler(logger: LoggerProvider) {
  return fp(
    async app => {
      app.setErrorHandler(function errorHandlerHook(error, _request, reply) {
        const exception = exceptionMapper.toException(error);

        // Business rejections are logged (at warn) by the use case decorator; unexpected failures here, once.
        if (exception.reportable) {
          logger.error(exception.message, { code: exception.code, ...exception.metadata, err: exception.cause });
        }

        return sendException(reply, exception);
      });

      app.setNotFoundHandler(function notFoundHandler(request, reply) {
        return sendException(reply, new NotFoundException(`Route ${request.method}:${request.url} not found`));
      });
    },
    { name: 'error-handler' },
  );
}

export { errorHandler };
