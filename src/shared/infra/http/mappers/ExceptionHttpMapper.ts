import { ExceptionCode } from '@shared/domain/enums/ExceptionCode';

type HttpMapping = {
  status: number;
  error: string;
};

class ExceptionHttpMapper {
  private static readonly mappings: Record<ExceptionCode, HttpMapping> = {
    [ExceptionCode.InvalidArgument]: { status: 400, error: 'Bad Request' },
    [ExceptionCode.Unauthenticated]: { status: 401, error: 'Unauthorized' },
    [ExceptionCode.PermissionDenied]: { status: 403, error: 'Forbidden' },
    [ExceptionCode.NotFound]: { status: 404, error: 'Not Found' },
    [ExceptionCode.Conflict]: { status: 409, error: 'Conflict' },
    [ExceptionCode.Expired]: { status: 410, error: 'Gone' },
    [ExceptionCode.FailedPrecondition]: { status: 412, error: 'Precondition Failed' },
    [ExceptionCode.Validation]: { status: 422, error: 'Unprocessable Entity' },
    [ExceptionCode.ResourceExhausted]: { status: 429, error: 'Too Many Requests' },
    [ExceptionCode.Internal]: { status: 500, error: 'Internal Server Error' },
    [ExceptionCode.Unavailable]: { status: 503, error: 'Service Unavailable' },
  };

  private static readonly defaultMapping: HttpMapping = {
    status: 500,
    error: 'Internal Server Error',
  };

  static toHttp(code: ExceptionCode): HttpMapping {
    return ExceptionHttpMapper.mappings[code] ?? ExceptionHttpMapper.defaultMapping;
  }
}

export { ExceptionHttpMapper };
