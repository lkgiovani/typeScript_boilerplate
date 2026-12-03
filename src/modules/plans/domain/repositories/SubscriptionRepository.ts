import type { Subscription } from '../models/Subscription';

/** Stores subscriptions. Lookups throw NOT_FOUND when nothing matches, never return null. */
interface SubscriptionRepository {
  /**
   * CONFLICT when the user already has an open subscription (a checkout in progress or a running
   * subscription): the storage allows one per user, so concurrent checkouts cannot both succeed.
   */
  add(subscription: Subscription): Promise<Subscription>;
  save(subscription: Subscription): Promise<Subscription>;
  getById(id: number): Promise<Subscription>;
  /** The subscription that currently grants the user access (active or trialing). */
  getActiveByUserId(userId: number): Promise<Subscription>;
  /** The user's subscription still alive at the gateway (including a checkout in progress). */
  getOpenByUserId(userId: number): Promise<Subscription>;
  getByGatewaySubscriptionId(gatewayName: string, gatewaySubscriptionId: string): Promise<Subscription>;
  /** The subscription a checkout session created. */
  getByCheckoutSessionId(gatewayName: string, checkoutSessionId: string): Promise<Subscription>;
  /** The customer's subscription still alive at the gateway (including a checkout in progress). */
  getOpenByGatewayCustomerId(gatewayName: string, gatewayCustomerId: string): Promise<Subscription>;
}

export type { SubscriptionRepository };
