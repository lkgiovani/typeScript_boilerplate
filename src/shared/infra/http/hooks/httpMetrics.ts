import { parseContentLength } from '@shared/infra/functions/parse';
import { elapsedSeconds } from '@shared/infra/functions/time';
import {
  httpServerActiveRequests,
  httpServerRequestBodySize,
  httpServerRequestDuration,
} from '@shared/infra/metrics/opentelemetry/httpMetrics';
import type { FastifyRequest } from 'fastify';
import fp from 'fastify-plugin';

// Unmatched requests (404) share one label: using the raw URL would create one series per path.
const UNMATCHED_ROUTE = 'UNMATCHED';

function routeOf(request: FastifyRequest): string {
  return request.routeOptions?.url ?? UNMATCHED_ROUTE;
}

type DurationAttributes = {
  method: string;
  route: string;
  status: number;
};

type RouteAttributes = {
  method: string;
  route: string;
};

const httpMetrics = fp(async app => {
  app.addHook('onRequest', function httpMetricsOnRequest(request, _reply, done) {
    request.startTime = performance.now();

    const routeAttributes = getRouteAttributes({
      method: request.method,
      route: routeOf(request),
    });

    httpServerActiveRequests.add(1, routeAttributes);

    const contentLength = parseContentLength(request.headers['content-length']);
    if (contentLength) httpServerRequestBodySize.record(contentLength, routeAttributes);

    done();
  });

  app.addHook('onResponse', function httpMetricsOnResponse(request, reply, done) {
    const method = request.method;
    const route = routeOf(request);
    const elapsed = elapsedSeconds(request.startTime ?? 0);
    const status = reply.statusCode;

    httpServerRequestDuration.record(elapsed, getDurationAttributes({ method, route, status }));
    httpServerActiveRequests.add(-1, getRouteAttributes({ method, route }));

    done();
  });
});

function getDurationAttributes({ method, route, status }: DurationAttributes) {
  return {
    'http.request.method': method,
    'http.route': route,
    'http.response.status_code': status,
  };
}

function getRouteAttributes({ method, route }: RouteAttributes) {
  return {
    'http.request.method': method,
    'http.route': route,
  };
}

export { httpMetrics };
