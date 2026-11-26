import type { UpdatePaymentMethodInput } from '@modules/plans/application/usecases/DTOs/SubscriptionDTOs';
import { PlansErrors } from '@modules/plans/domain/errors';
import type { PaymentGateway } from '@modules/plans/domain/providers/PaymentGateway';
import type { SubscriptionRepository } from '@modules/plans/domain/repositories/SubscriptionRepository';
import type { UseCase } from '@shared/application/UseCase';

/** Replaces the default payment method of the customer behind the user's active subscription. */
class UpdatePaymentMethodUseCase implements UseCase<UpdatePaymentMethodInput, void> {
  constructor(
    private readonly subscriptions: SubscriptionRepository,
    private readonly gateway: PaymentGateway,
  ) {}

  async execute(input: UpdatePaymentMethodInput): Promise<void> {
    const subscription = await this.subscriptions.getActiveByUserId(input.userId);
    const customerId = subscription.gatewayCustomerId;
    if (!customerId) throw PlansErrors.customerNotFoundInGateway();

    try {
      await this.gateway.updatePaymentMethod({ customerId, paymentMethodId: input.paymentMethodId });
    } catch (error) {
      throw PlansErrors.failedToUpdatePaymentMethod().withCause(error);
    }
  }
}

export { UpdatePaymentMethodUseCase };
