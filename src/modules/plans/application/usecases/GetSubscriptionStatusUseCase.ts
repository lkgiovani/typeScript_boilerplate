import type {
  GetSubscriptionStatusOutput,
  UserSubscriptionInput,
} from '@modules/plans/application/usecases/DTOs/SubscriptionDTOs';
import { PlansErrors } from '@modules/plans/domain/errors';
import type { PaymentGateway, SubscriptionStatusSnapshot } from '@modules/plans/domain/providers/PaymentGateway';
import type { SubscriptionRepository } from '@modules/plans/domain/repositories/SubscriptionRepository';
import type { UseCase } from '@shared/application/UseCase';

/** Asks the gateway for the live state of the user's active subscription. */
class GetSubscriptionStatusUseCase implements UseCase<UserSubscriptionInput, GetSubscriptionStatusOutput> {
  constructor(
    private readonly subscriptions: SubscriptionRepository,
    private readonly gateway: PaymentGateway,
  ) {}

  async execute(input: UserSubscriptionInput): Promise<GetSubscriptionStatusOutput> {
    const subscription = await this.subscriptions.getActiveByUserId(input.userId);
    const gatewaySubscriptionId = subscription.gatewaySubscriptionId;
    if (!gatewaySubscriptionId) throw PlansErrors.subscriptionNotFound();

    let snapshot: SubscriptionStatusSnapshot;
    try {
      snapshot = await this.gateway.getSubscriptionStatus(gatewaySubscriptionId);
    } catch (error) {
      throw PlansErrors.failedToFetchSubscriptionStatus().withCause(error);
    }

    return {
      status: snapshot.status ?? '',
      currentPeriodStart: snapshot.currentPeriodStart ?? null,
      currentPeriodEnd: snapshot.currentPeriodEnd ?? null,
      cancelAtPeriodEnd: snapshot.cancelAtPeriodEnd,
    };
  }
}

export { GetSubscriptionStatusUseCase };
