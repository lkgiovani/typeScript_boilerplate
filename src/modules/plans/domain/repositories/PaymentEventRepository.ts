import type { PaymentEvent } from '../models/PaymentEvent';

/** Stores the webhook event log. Lookups throw NOT_FOUND (`PlansErrors.paymentEventNotFound`). */
interface PaymentEventRepository {
  /** Stores the event unless (gateway, event id) is already logged. */
  addIfAbsent(event: PaymentEvent): Promise<void>;
  /**
   * Loads the event and locks it until the surrounding transaction ends, so concurrent deliveries are
   * applied once. Must be called inside `TxManager.withinTx`.
   */
  lockByGatewayEventId(gatewayName: string, gatewayEventId: string): Promise<PaymentEvent>;
  getByGatewayEventId(gatewayName: string, gatewayEventId: string): Promise<PaymentEvent>;
  save(event: PaymentEvent): Promise<void>;
}

export type { PaymentEventRepository };
