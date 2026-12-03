import { requestContextStorage } from '@shared/infra/context/requestContext';
import fp from 'fastify-plugin';
import { ulid } from 'ulid';

/** What a client-chosen request id may look like. Anything else is replaced, never logged or echoed. */
const REQUEST_ID = /^[A-Za-z0-9._-]{1,64}$/;

function requestIdFrom(header: string | string[] | undefined): string {
  return typeof header === 'string' && REQUEST_ID.test(header) ? header : ulid();
}

const requestContext = fp(async app => {
  app.addHook('onRequest', function requestContextHandler(request, reply, done) {
    const requestId = requestIdFrom(request.headers['x-request-id']);
    requestContextStorage.enterWith({ requestId });

    reply.header('x-request-id', requestId);
    done();
  });
});

export { requestContext, requestIdFrom };
