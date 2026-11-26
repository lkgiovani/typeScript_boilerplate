/** The persisted state of a PaymentEvent. */
interface PaymentEventSnapshot {
  id: number;
  gatewayEventId: string;
  gatewayName: string;
  eventType: string;
  subscriptionId: number | null;
  userId: number | null;
  /** The event as the gateway sent it, kept for auditing. Always a JSON value. */
  payload: unknown;
  processed: boolean;
  processedAt: Date | null;
  error: string | null;
  createdAt: Date;
}

/** A JSON value to store: a JSON string is parsed, anything missing or unparseable becomes `{}`. */
function normalizePayload(payload: unknown): unknown {
  if (payload === undefined || payload === null || payload === '') return {};
  if (typeof payload !== 'string') return payload;
  try {
    return JSON.parse(payload);
  } catch {
    return {};
  }
}

/**
 * The log entry of a gateway webhook event. It makes webhook handling idempotent: an event is applied
 * at most once.
 */
class PaymentEvent {
  private constructor(private state: PaymentEventSnapshot) {}

  /** The log entry of an incoming event. */
  static create(gatewayName: string, gatewayEventId: string, eventType: string, payload: unknown): PaymentEvent {
    return new PaymentEvent({
      id: 0,
      gatewayEventId,
      gatewayName,
      eventType,
      subscriptionId: null,
      userId: null,
      payload: normalizePayload(payload),
      processed: false,
      processedAt: null,
      error: null,
      createdAt: new Date(),
    });
  }

  /** Rebuilds an event from storage. For repositories only. */
  static restore(snapshot: PaymentEventSnapshot): PaymentEvent {
    return new PaymentEvent({ ...snapshot });
  }

  snapshot(): PaymentEventSnapshot {
    return { ...this.state };
  }

  get id(): number {
    return this.state.id;
  }

  get processed(): boolean {
    return this.state.processed;
  }

  get error(): string | null {
    return this.state.error;
  }

  /** The event was applied. */
  markProcessed(now: Date): void {
    this.state.processed = true;
    this.state.processedAt = now;
    this.state.error = null;
  }

  /** Applying the event failed. It stays unprocessed so the gateway retry applies it again. */
  markFailed(reason: string): void {
    this.state.processed = false;
    this.state.processedAt = null;
    this.state.error = reason;
  }
}

export { PaymentEvent, type PaymentEventSnapshot };
