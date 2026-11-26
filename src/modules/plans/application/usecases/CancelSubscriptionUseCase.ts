import type { UserSubscriptionInput } from '@modules/plans/application/usecases/DTOs/SubscriptionDTOs';
import type { PaymentGateway } from '@modules/plans/domain/providers/PaymentGateway';
import type { SubscriptionRepository } from '@modules/plans/domain/repositories/SubscriptionRepository';
import type { UseCase } from '@shared/application/UseCase';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';

/** Cancels the user's active subscription at the gateway and locally. */
class CancelSubscriptionUseCase implements UseCase<UserSubscriptionInput, void> {
  constructor(
    private readonly subscriptions: SubscriptionRepository,
    private readonly gateway: PaymentGateway,
    private readonly logger: LoggerProvider,
  ) {}

  async execute(input: UserSubscriptionInput): Promise<void> {
    const subscription = await this.subscriptions.getActiveByUserId(input.userId);

    const gatewaySubscriptionId = subscription.gatewaySubscriptionId;
    if (gatewaySubscriptionId) {
      // The gateway may have canceled it already: the local cancellation proceeds anyway.
      try {
        await this.gateway.cancelSubscription(gatewaySubscriptionId);
      } catch (error) {
        this.logger.warn('failed to cancel gateway subscription', {
          subscriptionId: subscription.id,
          gatewaySubscriptionId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    subscription.cancel(new Date());
    await this.subscriptions.save(subscription);
  }
}

export { CancelSubscriptionUseCase };
