import { ResourceExhaustedException } from '@shared/domain/exceptions/ResourceExhaustedException';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';

/** `max` requests per window of `windowMs`. */
interface RateLimit {
  max: number;
  windowMs: number;
}

/** The limits of the credential routes (login, register, password reset...). */
interface CredentialRateLimits {
  /** Per client IP. Replaces the global limit on the route. */
  ip: RateLimit;
  /** Per target account, whatever IP the attempts come from. */
  account: RateLimit;
}

type AccountOf = (request: FastifyRequest) => string | undefined;

/** Route `config` that replaces the global per-IP limit with a stricter one. */
function ipRateLimit(limit: RateLimit) {
  return { rateLimit: { max: limit.max, timeWindow: limit.windowMs } };
}

/**
 * `preHandler` hook that limits the attempts against one account, so guessing a password cannot be
 * spread over many IPs. `accountOf` reads the account identifier (the email, or the authenticated
 * user) from the request; requests without one are left to the per-IP limit.
 */
function accountRateLimit(
  app: Pick<FastifyInstance, 'createRateLimit'>,
  scope: string,
  limit: RateLimit,
  accountOf: AccountOf,
) {
  const check = app.createRateLimit({
    max: limit.max,
    timeWindow: limit.windowMs,
    keyGenerator: request => `account:${scope}:${accountOf(request) ?? ''}`,
    allowList: request => accountOf(request) === undefined,
  });

  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    const result = await check(request);
    if (result.isAllowed || !result.isExceeded) return;

    reply.header('retry-after', result.ttlInSeconds);
    throw new ResourceExhaustedException('Too many attempts for this account, try again later');
  };
}

export { accountRateLimit, type CredentialRateLimits, ipRateLimit, type RateLimit };
