import { trace } from '@opentelemetry/api';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';
import { requestContextStorage } from '@shared/infra/context/requestContext';
import pino, { type Logger, type LoggerOptions } from 'pino';

interface PinoLoggerConfig {
  level: string;
  serviceName: string;
  serviceVersion: string;
  environment: string;
}

/** Adds requestId/traceId/spanId to every log line so Grafana can link logs to traces (field `traceId`). */
function correlationMixin(): Record<string, string> {
  const fields: Record<string, string> = {};

  const requestId = requestContextStorage.getStore()?.requestId;
  if (requestId) fields.requestId = requestId;

  const spanContext = trace.getActiveSpan()?.spanContext();
  if (spanContext) {
    fields.traceId = spanContext.traceId;
    fields.spanId = spanContext.spanId;
  }

  return fields;
}

const REDACTED = '[REDACTED]';

/** Field names that carry credentials. Matched at the top level and one level down (`meta.password`). */
const SECRET_FIELDS = [
  'password',
  'currentPassword',
  'newPassword',
  'passwordHash',
  'token',
  'tokenHash',
  'accessToken',
  'refreshToken',
  'secret',
  'authorization',
  'cookie',
  'set-cookie',
];

const REDACT_PATHS = [
  ...SECRET_FIELDS.flatMap(field => [`["${field}"]`, `*["${field}"]`]),
  'headers.authorization',
  'headers.cookie',
  '*.headers.authorization',
  '*.headers.cookie',
];

/** The only parts of a database driver error that are safe to log: none of them carries row data. */
const DRIVER_ERROR_FIELDS = ['code', 'constraint', 'table', 'column', 'schema', 'severity', 'routine'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

/**
 * Removes the query parameters from a serialized database error (TypeORM's QueryFailedError keeps them
 * in `parameters`, the driver in `driverError`): they hold what was being written, including password
 * hashes and single-use tokens. The SQL text stays: it only has placeholders.
 */
function scrubDatabaseError(serialized: Record<string, unknown>): Record<string, unknown> {
  delete serialized.parameters;

  if (isRecord(serialized.driverError)) {
    const driverError = serialized.driverError;
    serialized.driverError = Object.fromEntries(
      DRIVER_ERROR_FIELDS.filter(field => field in driverError).map(field => [field, driverError[field]]),
    );
  }

  if (isRecord(serialized.cause)) scrubDatabaseError(serialized.cause);
  return serialized;
}

function serializeError(error: unknown): unknown {
  if (!(error instanceof Error)) return error;

  return scrubDatabaseError(pino.stdSerializers.err(error) as unknown as Record<string, unknown>);
}

/** Options shared by every logger of the app: correlation ids in, credentials and query parameters out. */
function loggerOptions(level: string): LoggerOptions {
  return {
    level,
    mixin: correlationMixin,
    redact: { paths: REDACT_PATHS, censor: REDACTED },
    serializers: { err: serializeError, error: serializeError },
  };
}

class PinoLoggerProvider implements LoggerProvider {
  private constructor(private readonly logger: Logger) {}

  static create(config: PinoLoggerConfig): PinoLoggerProvider {
    const prettyTransport = pino.transport({
      target: 'pino-pretty',
      level: config.level,
      options: {
        ignore: 'requestId,traceId,spanId',
      },
    });

    const otelTransport = pino.transport({
      target: 'pino-opentelemetry-transport',
      level: config.level,
      options: {
        loggerName: config.serviceName,
        serviceVersion: config.serviceVersion,
        resourceAttributes: {
          'service.name': config.serviceName,
          'service.version': config.serviceVersion,
          'deployment.environment.name': config.environment,
        },
      },
    });

    const multistream = pino.multistream([
      { stream: prettyTransport, level: config.level },
      { stream: otelTransport, level: config.level },
    ]);

    return new PinoLoggerProvider(pino(loggerOptions(config.level), multistream));
  }

  info(message: string, meta?: Record<string, unknown>): void {
    this.logger.info(meta, message);
  }

  warn(message: string, meta?: Record<string, unknown>): void {
    this.logger.warn(meta, message);
  }

  error(message: string | Error, meta?: Record<string, unknown>): void {
    if (message instanceof Error) {
      this.logger.error({ err: message, ...meta }, message.message);
      return;
    }

    this.logger.error(meta, message);
  }

  debug(message: string, meta?: Record<string, unknown>): void {
    this.logger.debug(meta, message);
  }

  child(bindings: Record<string, unknown>): LoggerProvider {
    return new PinoLoggerProvider(this.logger.child(bindings));
  }

  async flush(): Promise<void> {
    await new Promise<void>(resolve => {
      this.logger.flush(() => resolve());
    });
  }
}

export { loggerOptions, type PinoLoggerConfig, PinoLoggerProvider };
