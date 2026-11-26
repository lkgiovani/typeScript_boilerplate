import type {
  CheckFeatureAccessInput,
  CheckFeatureAccessOutput,
} from '@modules/plans/application/usecases/DTOs/SubscriptionDTOs';
import { PlansErrors } from '@modules/plans/domain/errors';
import type { UseCase } from '@shared/application/UseCase';
import { type AuthHook, principalOf } from '@shared/infra/http/auth/httpAuth';
import type { FastifyRequest } from 'fastify';

const granted = new WeakMap<FastifyRequest, CheckFeatureAccessOutput>();

/**
 * Blocks requests from users whose plan does not include a feature. The rule itself lives in the
 * CheckFeatureAccess use case. No route of this module uses it; apps add it to their own routes:
 *
 *   app.get('/reports/export', { onRequest: [auth.required, featureGate.requireFeature('export')] }, handler)
 */
class FeatureGate {
  constructor(private readonly checkAccess: UseCase<CheckFeatureAccessInput, CheckFeatureAccessOutput>) {}

  /** Lets through only users whose active subscription grants `feature`. Must run after `Authenticator.required`. */
  requireFeature(feature: string): AuthHook {
    return async request => {
      const principal = principalOf(request);
      if (!principal) throw PlansErrors.authRequired();

      granted.set(request, await this.checkAccess.execute({ userId: principal.userId, feature }));
    };
  }
}

/** The subscription that granted the feature to a request that passed `requireFeature`. */
function featureAccessOf(request: FastifyRequest): CheckFeatureAccessOutput | undefined {
  return granted.get(request);
}

export { FeatureGate, featureAccessOf };
