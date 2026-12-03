import type {
  CreateBillingPortalInput,
  CreateBillingPortalOutput,
} from '@modules/plans/application/usecases/DTOs/SubscriptionDTOs';
import { PlansErrors } from '@modules/plans/domain/errors';
import type { ReturnUrlPolicy } from '@modules/plans/domain/models/ReturnUrlPolicy';
import type { PaymentGateway, PortalResult } from '@modules/plans/domain/providers/PaymentGateway';
import type { SubscriptionRepository } from '@modules/plans/domain/repositories/SubscriptionRepository';
import type { UseCase } from '@shared/application/UseCase';

/** Opens a gateway-hosted billing portal session for the customer of the user's active subscription. */
class CreateBillingPortalUseCase implements UseCase<CreateBillingPortalInput, CreateBillingPortalOutput> {
  constructor(
    private readonly subscriptions: SubscriptionRepository,
    private readonly gateway: PaymentGateway,
    private readonly returnUrls: ReturnUrlPolicy,
  ) {}

  async execute(input: CreateBillingPortalInput): Promise<CreateBillingPortalOutput> {
    this.returnUrls.ensureAllowed(input.returnUrl);
    const subscription = await this.subscriptions.getActiveByUserId(input.userId);
    const customerId = subscription.gatewayCustomerId;
    if (!customerId) throw PlansErrors.customerNotFoundInGateway();

    let session: PortalResult;
    try {
      session = await this.gateway.createBillingPortalSession({ customerId, returnUrl: input.returnUrl });
    } catch (error) {
      throw PlansErrors.failedToCreatePortalSession().withCause(error);
    }
    return { url: session.url };
  }
}

export { CreateBillingPortalUseCase };
