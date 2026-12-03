import type { UserSubscriptionInput } from '@modules/plans/application/usecases/DTOs/SubscriptionDTOs';
import { PlansErrors } from '@modules/plans/domain/errors';
import { SubscriptionStatus } from '@modules/plans/domain/models/Subscription';
import type { PaymentGateway } from '@modules/plans/domain/providers/PaymentGateway';
import type { SubscriptionRepository } from '@modules/plans/domain/repositories/SubscriptionRepository';
import type { UseCase } from '@shared/application/UseCase';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';

/**
 * Cancels the user's active subscription at the gateway and locally. When the gateway refuses, the
 * local record stays active: canceling only here would leave the user billed while the app says
 * "canceled". The only exception is a subscription the gateway already ended.
 */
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
      try {
        await this.gateway.cancelSubscription(gatewaySubscriptionId);
      } catch (error) {
        if (!(await this.alreadyEndedAtGateway(gatewaySubscriptionId))) {
          throw PlansErrors.failedToCancelSubscription().withCause(error);
        }
        this.logger.warn('gateway subscription already ended, canceling locally', {
          subscriptionId: subscription.id,
          gatewaySubscriptionId,
        });
      }
    }

    subscription.cancel(new Date());
    await this.subscriptions.save(subscription);
  }

  private async alreadyEndedAtGateway(gatewaySubscriptionId: string): Promise<boolean> {
    try {
      const { status } = await this.gateway.getSubscriptionStatus(gatewaySubscriptionId);
      return status === SubscriptionStatus.Canceled || status === SubscriptionStatus.Expired;
    } catch {
      return false;
    }
  }
}

export { CancelSubscriptionUseCase };
