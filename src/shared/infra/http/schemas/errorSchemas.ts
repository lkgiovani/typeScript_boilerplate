import { z } from 'zod';

const ErrorResponse = <S extends number, E extends string>(status: S, error: E) =>
  z.object({
    status: z.literal(status),
    error: z.literal(error),
    message: z.string(),
  });

const BadRequestResponse = ErrorResponse(400, 'Bad Request');
const UnauthorizedResponse = ErrorResponse(401, 'Unauthorized');
const ForbiddenResponse = ErrorResponse(403, 'Forbidden');
const NotFoundResponse = ErrorResponse(404, 'Not Found');
const ConflictResponse = ErrorResponse(409, 'Conflict');
const GoneResponse = ErrorResponse(410, 'Gone');
const PreconditionFailedResponse = ErrorResponse(412, 'Precondition Failed');
const ValidationErrorResponse = ErrorResponse(422, 'Unprocessable Entity').extend({
  details: z.record(z.string(), z.string()).optional(),
});
const TooManyRequestsResponse = ErrorResponse(429, 'Too Many Requests');
const InternalErrorResponse = ErrorResponse(500, 'Internal Server Error');
const ServiceUnavailableResponse = ErrorResponse(503, 'Service Unavailable');

/** `{ message }` body of endpoints that only confirm an action. */
const MessageResponse = z.object({ message: z.string() });

export {
  BadRequestResponse,
  ConflictResponse,
  ForbiddenResponse,
  GoneResponse,
  InternalErrorResponse,
  MessageResponse,
  NotFoundResponse,
  PreconditionFailedResponse,
  ServiceUnavailableResponse,
  TooManyRequestsResponse,
  UnauthorizedResponse,
  ValidationErrorResponse,
};
