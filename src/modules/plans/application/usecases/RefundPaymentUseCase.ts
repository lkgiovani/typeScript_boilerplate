import type {
  RefundPaymentInput,
  RefundPaymentOutput,
} from '@modules/plans/application/usecases/DTOs/SubscriptionDTOs';
import { PlansErrors } from '@modules/plans/domain/errors';
import type { PaymentGateway, RefundResult } from '@modules/plans/domain/providers/PaymentGateway';
import type { SubscriptionRepository } from '@modules/plans/domain/repositories/SubscriptionRepository';
import type { UseCase } from '@shared/application/UseCase';
import { BaseException } from '@shared/domain/exceptions/BaseException';

/**
 * Refunds a prior charge of a subscription (administrative). The charge must have been billed to the
 * customer of that subscription: the route cannot be used to refund an arbitrary charge.
 */
class RefundPaymentUseCase implements UseCase<RefundPaymentInput, RefundPaymentOutput> {
  constructor(
    private readonly subscriptions: SubscriptionRepository,
    private readonly gateway: PaymentGateway,
  ) {}

  async execute(input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    const subscription = await this.subscriptions.getById(input.subscriptionId);
    const customerId = subscription.gatewayCustomerId;
    if (!customerId || subscription.gatewayName !== this.gateway.name) throw PlansErrors.chargeNotOfSubscription();

    let result: RefundResult;
    try {
      result = await this.gateway.refundPayment({
        chargeId: input.chargeId,
        customerId,
        amountCents: input.amountCents,
        reason: input.reason,
      });
    } catch (error) {
      if (error instanceof BaseException && !error.reportable) throw error;
      throw PlansErrors.failedToRefundPayment().withCause(error);
    }
    return { refundId: result.refundId, status: result.status };
  }
}

export { RefundPaymentUseCase };
