import type { SubscribeInput, SubscribeOutput } from '@modules/plans/application/usecases/DTOs/SubscriptionDTOs';
import { PlansErrors } from '@modules/plans/domain/errors';
import type { ReturnUrlPolicy } from '@modules/plans/domain/models/ReturnUrlPolicy';
import { Subscription, SubscriptionStatus } from '@modules/plans/domain/models/Subscription';
import type { CheckoutResult, PaymentGateway } from '@modules/plans/domain/providers/PaymentGateway';
import type { BillingCustomerRepository } from '@modules/plans/domain/repositories/BillingCustomerRepository';
import type { PlanRepository } from '@modules/plans/domain/repositories/PlanRepository';
import type { SubscriptionRepository } from '@modules/plans/domain/repositories/SubscriptionRepository';
import type { Accounts } from '@modules/users/contract/Accounts';
import type { UseCase } from '@shared/application/UseCase';
import { ConflictException } from '@shared/domain/exceptions/ConflictException';
import { isNotFound } from '@shared/domain/exceptions/guards';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';

/**
 * Starts a checkout at the payment gateway. A user has at most one open subscription: the pending one
 * is stored BEFORE the gateway is called, under a unique index, so two concurrent requests cannot both
 * open a checkout that would be paid twice. An earlier checkout left unpaid is closed at the gateway
 * and replaced. The gateway customer of a user is created once and reused afterwards.
 */
class SubscribeUseCase implements UseCase<SubscribeInput, SubscribeOutput> {
  constructor(
    private readonly plans: PlanRepository,
    private readonly subscriptions: SubscriptionRepository,
    private readonly customers: BillingCustomerRepository,
    private readonly accounts: Accounts,
    private readonly gateway: PaymentGateway,
    private readonly returnUrls: ReturnUrlPolicy,
    private readonly logger: LoggerProvider,
  ) {}

  async execute(input: SubscribeInput): Promise<SubscribeOutput> {
    this.returnUrls.ensureAllowed(input.successUrl);
    this.returnUrls.ensureAllowed(input.cancelUrl);

    const plan = await this.plans.getBySlug(input.planSlug);
    const priceId = plan.checkoutPriceId();
    await this.closePreviousCheckout(input.userId);

    const customerId = await this.gatewayCustomer(input.userId);
    const pending = await this.reserve(
      Subscription.startCheckout(input.userId, plan.id, this.gateway.name, customerId),
    );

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
      await this.release(pending);
      throw PlansErrors.failedToCreateCheckout().withCause(error);
    }

    pending.attachCheckoutSession(session.sessionId);
    try {
      await this.subscriptions.save(pending);
    } catch (error) {
      throw PlansErrors.failedToCreateSubscription().withCause(error);
    }

    return { sessionId: session.sessionId, sessionUrl: session.sessionUrl };
  }

  /**
   * Makes room for a new checkout. A running subscription blocks it. A checkout left unpaid is closed at
   * the gateway first; if the gateway says it was paid meanwhile, the user is (about to be) subscribed.
   */
  private async closePreviousCheckout(userId: number): Promise<void> {
    let open: Subscription;
    try {
      open = await this.subscriptions.getOpenByUserId(userId);
    } catch (error) {
      if (isNotFound(error)) return;
      throw error;
    }

    if (open.status !== SubscriptionStatus.Incomplete) throw PlansErrors.alreadySubscribed();

    const sessionId = open.checkoutSessionId;
    if (!sessionId) {
      // Another request is creating this checkout right now, unless it died long ago.
      if (!open.isStalePendingCheckout(new Date())) throw PlansErrors.checkoutInProgress();
    } else {
      let closed: boolean;
      try {
        closed = await this.gateway.expireCheckoutSession(sessionId);
      } catch (error) {
        throw PlansErrors.failedToCreateCheckout().withCause(error);
      }
      if (!closed) throw PlansErrors.alreadySubscribed();
    }

    open.expire();
    await this.subscriptions.save(open);
  }

  /** Stores the pending subscription; the unique index turns a concurrent checkout into a conflict. */
  private async reserve(pending: Subscription): Promise<Subscription> {
    try {
      return await this.subscriptions.add(pending);
    } catch (error) {
      if (error instanceof ConflictException) throw PlansErrors.checkoutInProgress();
      throw PlansErrors.failedToCreateSubscription().withCause(error);
    }
  }

  /** The gateway refused the checkout: the pending subscription must not block the next attempt. */
  private async release(pending: Subscription): Promise<void> {
    pending.expire();
    try {
      await this.subscriptions.save(pending);
    } catch (error) {
      this.logger.warn('failed to expire a pending subscription', { subscriptionId: pending.id, err: error });
    }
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
