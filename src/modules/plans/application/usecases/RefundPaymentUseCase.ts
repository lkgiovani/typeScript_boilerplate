import type {
  RefundPaymentInput,
  RefundPaymentOutput,
} from '@modules/plans/application/usecases/DTOs/SubscriptionDTOs';
import { PlansErrors } from '@modules/plans/domain/errors';
import type { PaymentGateway, RefundResult } from '@modules/plans/domain/providers/PaymentGateway';
import type { SubscriptionRepository } from '@modules/plans/domain/repositories/SubscriptionRepository';
import type { UseCase } from '@shared/application/UseCase';

/** Refunds a prior charge of a subscription (administrative). */
class RefundPaymentUseCase implements UseCase<RefundPaymentInput, RefundPaymentOutput> {
  constructor(
    private readonly subscriptions: SubscriptionRepository,
    private readonly gateway: PaymentGateway,
  ) {}

  async execute(input: RefundPaymentInput): Promise<RefundPaymentOutput> {
    await this.subscriptions.getById(input.subscriptionId);

    let result: RefundResult;
    try {
      result = await this.gateway.refundPayment({
        chargeId: input.chargeId,
        amountCents: input.amountCents,
        reason: input.reason,
      });
    } catch (error) {
      throw PlansErrors.failedToRefundPayment().withCause(error);
    }
    return { refundId: result.refundId, status: result.status };
  }
}

export { RefundPaymentUseCase };
