import { opentelemetryConfig } from '@config/opentelemetry';
import { metrics } from '@opentelemetry/api';
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-proto';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { MeterProvider, PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { BatchSpanProcessor, NodeTracerProvider } from '@opentelemetry/sdk-trace-node';
import { contextSpanProcessor } from '@shared/infra/processors/opentelemetry/contextSpanProcessor';

// Runs on import. It MUST be the first import of src/index.ts: in ESM every import is evaluated
// before the importing module's body, so a setup function called from index.ts would run after
// meters (httpMetrics) and `pg` were already loaded, leaving them bound to the no-op providers.

const resource = resourceFromAttributes({
  'service.name': opentelemetryConfig.serviceName,
  'service.version': opentelemetryConfig.serviceVersion,
  'deployment.environment.name': opentelemetryConfig.deploymentEnvironment,
});

const tracerProvider = new NodeTracerProvider({
  resource,
  spanProcessors: [contextSpanProcessor, new BatchSpanProcessor(new OTLPTraceExporter())],
});

tracerProvider.register();

const meterProvider = new MeterProvider({
  resource,
  readers: [
    new PeriodicExportingMetricReader({
      exporter: new OTLPMetricExporter(),
    }),
  ],
});

metrics.setGlobalMeterProvider(meterProvider);

new PgInstrumentation({
  requestHook: span => {
    span.setAttribute('db.statement', '');
  },
}).enable();

/** Flushes pending spans and metrics. */
async function shutdownInstrumentation(): Promise<void> {
  await Promise.allSettled([tracerProvider.shutdown(), meterProvider.shutdown()]);
}

export { shutdownInstrumentation };
