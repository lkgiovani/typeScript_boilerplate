import type { SubscribeInput, SubscribeOutput } from '@modules/plans/application/usecases/DTOs/SubscriptionDTOs';
import { PlansErrors } from '@modules/plans/domain/errors';
import { Subscription } from '@modules/plans/domain/models/Subscription';
import type { CheckoutResult, PaymentGateway } from '@modules/plans/domain/providers/PaymentGateway';
import type { BillingCustomerRepository } from '@modules/plans/domain/repositories/BillingCustomerRepository';
import type { PlanRepository } from '@modules/plans/domain/repositories/PlanRepository';
import type { SubscriptionRepository } from '@modules/plans/domain/repositories/SubscriptionRepository';
import type { Accounts } from '@modules/users/contract/Accounts';
import type { UseCase } from '@shared/application/UseCase';
import { isNotFound } from '@shared/domain/exceptions/guards';

/**
 * Starts a checkout at the payment gateway and records the pending subscription. The gateway customer
 * of a user is created once and reused afterwards.
 */
class SubscribeUseCase implements UseCase<SubscribeInput, SubscribeOutput> {
  constructor(
    private readonly plans: PlanRepository,
    private readonly subscriptions: SubscriptionRepository,
    private readonly customers: BillingCustomerRepository,
    private readonly accounts: Accounts,
    private readonly gateway: PaymentGateway,
  ) {}

  async execute(input: SubscribeInput): Promise<SubscribeOutput> {
    await this.ensureNotEntitled(input.userId);

    const plan = await this.plans.getBySlug(input.planSlug);
    const priceId = plan.checkoutPriceId();
    const customerId = await this.gatewayCustomer(input.userId);

    // Gateway calls stay outside any database transaction.
    let session: CheckoutResult;
    try {
      session = await this.gateway.createCheckoutSession({
        customerId,
        priceId,
        successUrl: input.successUrl,
        cancelUrl: input.cancelUrl,
      });
    } catch (error) {
      throw PlansErrors.failedToCreateCheckout().withCause(error);
    }

    const pending = Subscription.startCheckout(input.userId, plan.id, this.gateway.name, customerId, session.sessionId);
    try {
      await this.subscriptions.add(pending);
    } catch (error) {
      throw PlansErrors.failedToCreateSubscription().withCause(error);
    }

    return { sessionId: session.sessionId, sessionUrl: session.sessionUrl };
  }

  /** A user holds at most one subscription that grants access. */
  private async ensureNotEntitled(userId: number): Promise<void> {
    try {
      await this.subscriptions.getActiveByUserId(userId);
    } catch (error) {
      if (isNotFound(error)) return;
      throw error;
    }
    throw PlansErrors.alreadySubscribed();
  }

  /** The user's customer at the active gateway, created on the first checkout. */
  private async gatewayCustomer(userId: number): Promise<string> {
    try {
      return (await this.customers.find(userId, this.gateway.name)).gatewayCustomerId;
    } catch (error) {
      if (!isNotFound(error)) throw error;
    }

    const account = await this.accounts.get(userId);
    let customerId: string;
    try {
      customerId = await this.gateway.createCustomer({ email: account.email, name: account.name });
    } catch (error) {
      throw PlansErrors.failedToCreateCustomer().withCause(error);
    }

    await this.customers.add({ userId, gatewayName: this.gateway.name, gatewayCustomerId: customerId });
    return customerId;
  }
}

export { SubscribeUseCase };
