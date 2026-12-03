import type { HandleWebhookInput } from '@modules/plans/application/usecases/DTOs/SubscriptionDTOs';
import { PlansErrors } from '@modules/plans/domain/errors';
import { PaymentEvent } from '@modules/plans/domain/models/PaymentEvent';
import type { Subscription } from '@modules/plans/domain/models/Subscription';
import { type GatewayEvent, GatewayEventType } from '@modules/plans/domain/providers/PaymentGateway';
import type { PaymentEventRepository } from '@modules/plans/domain/repositories/PaymentEventRepository';
import type { SubscriptionRepository } from '@modules/plans/domain/repositories/SubscriptionRepository';
import type { UseCase } from '@shared/application/UseCase';
import { isNotFound } from '@shared/domain/exceptions/guards';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';
import type { TxManager } from '@shared/domain/providers/TxManager/TxManager';

type SubscriptionLookup = () => Promise<Subscription>;

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Applies a gateway event to the local subscription.
 *
 * Each event is applied at most once: it is logged first, then the state change and the "processed"
 * mark are committed in one transaction. If the change fails nothing is marked processed, so the
 * gateway retry applies it.
 */
class HandleWebhookUseCase implements UseCase<HandleWebhookInput, void> {
  constructor(
    private readonly subscriptions: SubscriptionRepository,
    private readonly events: PaymentEventRepository,
    private readonly tx: TxManager,
    private readonly logger: LoggerProvider,
  ) {}

  async execute({ gatewayName, event }: HandleWebhookInput): Promise<void> {
    if (!event?.gatewayEventId) throw PlansErrors.invalidGatewayEvent();

    await this.events.addIfAbsent(PaymentEvent.create(gatewayName, event.gatewayEventId, event.type, event.rawPayload));

    try {
      await this.tx.withinTx(async () => {
        const logged = await this.events.lockByGatewayEventId(gatewayName, event.gatewayEventId);
        if (logged.processed) return; // duplicate delivery

        await this.apply(gatewayName, event);
        logged.markProcessed(new Date());
        await this.events.save(logged);
      });
    } catch (error) {
      await this.recordFailure(gatewayName, event.gatewayEventId, error);
      throw error;
    }
  }

  /** Routes the canonical event to the subscription behavior it describes. */
  private apply(gatewayName: string, event: GatewayEvent): Promise<void> {
    switch (event.type) {
      case GatewayEventType.CheckoutCompleted:
        // Only a collected payment grants access; a delayed payment method only links the gateway
        // subscription, and "payment succeeded" activates it later.
        return this.onSubscription(this.byCheckout(gatewayName, event), event, sub =>
          event.paymentSettled === true
            ? sub.activate(event.gatewaySubscriptionRef)
            : sub.linkGatewaySubscription(event.gatewaySubscriptionRef),
        );
      case GatewayEventType.CheckoutExpired:
        return this.onSubscription(this.bySession(gatewayName, event), event, sub => sub.expire());
      case GatewayEventType.PaymentSucceeded:
        return this.onSubscription(this.byGatewaySubscription(gatewayName, event), event, sub =>
          sub.confirmPayment(event.currentPeriodStart, event.currentPeriodEnd),
        );
      case GatewayEventType.PaymentFailed:
        return this.onSubscription(this.byGatewaySubscription(gatewayName, event), event, sub => sub.markPastDue());
      case GatewayEventType.SubscriptionUpdated:
        return this.onSubscription(this.byGatewaySubscription(gatewayName, event), event, sub =>
          sub.syncFromGateway(event.status, event.cancelAtPeriodEnd),
        );
      case GatewayEventType.SubscriptionCanceled:
        return this.onSubscription(this.byGatewaySubscription(gatewayName, event), event, sub =>
          sub.cancel(new Date()),
        );
      default:
        // Events with no local meaning are acknowledged so the gateway stops retrying.
        this.logger.info('gateway event with no local effect', {
          eventType: event.type,
          eventId: event.gatewayEventId,
        });
        return Promise.resolve();
    }
  }

  /**
   * The subscription a completed checkout paid for: by the checkout session when the gateway reports it,
   * otherwise (or for subscriptions created before sessions were tracked) by the customer.
   */
  private byCheckout(gatewayName: string, event: GatewayEvent): SubscriptionLookup | undefined {
    const byCustomer = this.byCustomer(gatewayName, event);
    const sessionId = event.gatewayCheckoutSessionRef;
    if (!sessionId) return byCustomer;

    return async () => {
      try {
        return await this.subscriptions.getByCheckoutSessionId(gatewayName, sessionId);
      } catch (error) {
        if (isNotFound(error) && byCustomer) return byCustomer();
        throw error;
      }
    };
  }

  /** By the checkout session only: an expired session must not touch another checkout of the customer. */
  private bySession(gatewayName: string, event: GatewayEvent): SubscriptionLookup | undefined {
    const sessionId = event.gatewayCheckoutSessionRef;
    if (!sessionId) return undefined;
    return () => this.subscriptions.getByCheckoutSessionId(gatewayName, sessionId);
  }

  private byCustomer(gatewayName: string, event: GatewayEvent): SubscriptionLookup | undefined {
    const customerId = event.gatewayCustomerRef;
    if (!customerId) return undefined;
    return () => this.subscriptions.getOpenByGatewayCustomerId(gatewayName, customerId);
  }

  private byGatewaySubscription(gatewayName: string, event: GatewayEvent): SubscriptionLookup | undefined {
    const subscriptionId = event.gatewaySubscriptionRef;
    if (!subscriptionId) return undefined;
    return () => this.subscriptions.getByGatewaySubscriptionId(gatewayName, subscriptionId);
  }

  /**
   * Loads the subscription an event refers to, applies the change and saves it. Events about
   * subscriptions this system does not know are acknowledged: retrying would never make them appear.
   * So are events older than the last one applied: gateways do not deliver in order, and a late
   * "payment succeeded" must not revive a subscription canceled after it.
   */
  private async onSubscription(
    find: SubscriptionLookup | undefined,
    event: GatewayEvent,
    change: (subscription: Subscription) => void,
  ): Promise<void> {
    if (!find) return;

    let subscription: Subscription;
    try {
      subscription = await find();
    } catch (error) {
      if (!isNotFound(error)) throw error;
      this.logger.warn('gateway event for a subscription unknown locally');
      return;
    }

    if (!subscription.acceptsEventAt(event.occurredAt)) {
      this.logger.info('out-of-order gateway event ignored', {
        eventType: event.type,
        eventId: event.gatewayEventId,
        subscriptionId: subscription.id,
      });
      return;
    }

    change(subscription);
    subscription.recordEventAt(event.occurredAt);
    await this.subscriptions.save(subscription);
  }

  /** Keeps the reason of a failed event for auditing. Best effort: the caller gets the original error. */
  private async recordFailure(gatewayName: string, gatewayEventId: string, cause: unknown): Promise<void> {
    try {
      const logged = await this.events.getByGatewayEventId(gatewayName, gatewayEventId);
      logged.markFailed(messageOf(cause));
      await this.events.save(logged);
    } catch (error) {
      this.logger.warn('failed to record webhook failure', { eventId: gatewayEventId, error: messageOf(error) });
    }
  }
}

export { HandleWebhookUseCase };
