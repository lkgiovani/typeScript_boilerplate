import { trace } from '@opentelemetry/api';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';
import { requestContextStorage } from '@shared/infra/context/requestContext';
import pino, { type Logger } from 'pino';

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

    return new PinoLoggerProvider(pino({ level: config.level, mixin: correlationMixin }, multistream));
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

export { type PinoLoggerConfig, PinoLoggerProvider };
