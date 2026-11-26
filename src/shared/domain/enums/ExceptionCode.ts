/**
 * Transport-agnostic error codes. The HTTP layer translates them into status codes
 * (see shared/infra/http/mappers/ExceptionHttpMapper.ts); nothing here knows about HTTP.
 */
enum ExceptionCode {
  InvalidArgument = 'INVALID_ARGUMENT',
  Validation = 'VALIDATION',
  Unauthenticated = 'UNAUTHENTICATED',
  PermissionDenied = 'PERMISSION_DENIED',
  NotFound = 'NOT_FOUND',
  Conflict = 'CONFLICT',
  /** The operation is valid but the current state does not allow it (e.g. an account without a local password). */
  FailedPrecondition = 'FAILED_PRECONDITION',
  /** The resource existed but is no longer usable (e.g. an expired single-use token). */
  Expired = 'EXPIRED',
  ResourceExhausted = 'RESOURCE_EXHAUSTED',
  Unavailable = 'UNAVAILABLE',
  Internal = 'INTERNAL',
}

export { ExceptionCode };
