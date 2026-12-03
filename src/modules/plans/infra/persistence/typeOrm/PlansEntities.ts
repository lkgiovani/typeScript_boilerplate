import { EntitySchema } from 'typeorm';

// Rows of the plans module tables (migrations V6, V8, V9, V10, V12).

interface PlanRow {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  priceCents: number;
  currency: string;
  billingInterval: string;
  features: Record<string, unknown>;
  active: boolean;
  sortOrder: number;
  gatewayPriceId: string | null;
  gatewayName: string;
  createdAt: Date;
  updatedAt: Date | null;
}

const PlanEntity = new EntitySchema<PlanRow>({
  name: 'Plan',
  tableName: 'plans',
  columns: {
    id: { type: 'bigint', primary: true, generated: 'increment' },
    name: { type: 'varchar' },
    slug: { type: 'varchar' },
    description: { type: 'text', nullable: true },
    priceCents: { name: 'price_cents', type: 'bigint' },
    currency: { type: 'varchar' },
    billingInterval: { name: 'billing_interval', type: 'varchar' },
    features: { type: 'jsonb' },
    active: { type: 'boolean' },
    sortOrder: { name: 'sort_order', type: 'integer' },
    gatewayPriceId: { name: 'gateway_price_id', type: 'varchar', nullable: true },
    gatewayName: { name: 'gateway_name', type: 'varchar' },
    createdAt: { name: 'created_at', type: 'timestamp' },
    updatedAt: { name: 'updated_at', type: 'timestamp', nullable: true },
  },
});

interface SubscriptionRow {
  id: number;
  userId: number;
  planId: number;
  status: string;
  gatewaySubscriptionId: string | null;
  gatewayCustomerId: string | null;
  gatewayCheckoutSessionId: string | null;
  gatewayName: string;
  currentPeriodStart: Date | null;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  canceledAt: Date | null;
  trialEnd: Date | null;
  lastEventAt: Date | null;
  createdAt: Date;
  updatedAt: Date | null;
}

const SubscriptionEntity = new EntitySchema<SubscriptionRow>({
  name: 'Subscription',
  tableName: 'subscriptions',
  columns: {
    id: { type: 'bigint', primary: true, generated: 'increment' },
    userId: { name: 'user_id', type: 'bigint' },
    planId: { name: 'plan_id', type: 'bigint' },
    status: { type: 'varchar' },
    gatewaySubscriptionId: { name: 'gateway_subscription_id', type: 'varchar', nullable: true },
    gatewayCustomerId: { name: 'gateway_customer_id', type: 'varchar', nullable: true },
    gatewayCheckoutSessionId: { name: 'gateway_checkout_session_id', type: 'varchar', nullable: true },
    gatewayName: { name: 'gateway_name', type: 'varchar' },
    currentPeriodStart: { name: 'current_period_start', type: 'timestamp', nullable: true },
    currentPeriodEnd: { name: 'current_period_end', type: 'timestamp', nullable: true },
    cancelAtPeriodEnd: { name: 'cancel_at_period_end', type: 'boolean' },
    canceledAt: { name: 'canceled_at', type: 'timestamp', nullable: true },
    trialEnd: { name: 'trial_end', type: 'timestamp', nullable: true },
    lastEventAt: { name: 'last_gateway_event_at', type: 'timestamptz', nullable: true },
    createdAt: { name: 'created_at', type: 'timestamp' },
    updatedAt: { name: 'updated_at', type: 'timestamp', nullable: true },
  },
});

interface PaymentEventRow {
  id: number;
  gatewayEventId: string;
  gatewayName: string;
  eventType: string;
  subscriptionId: number | null;
  userId: number | null;
  payload: unknown;
  processed: boolean;
  processedAt: Date | null;
  error: string | null;
  createdAt: Date;
}

const PaymentEventEntity = new EntitySchema<PaymentEventRow>({
  name: 'PaymentEvent',
  tableName: 'payment_events',
  columns: {
    id: { type: 'bigint', primary: true, generated: 'increment' },
    gatewayEventId: { name: 'gateway_event_id', type: 'varchar' },
    gatewayName: { name: 'gateway_name', type: 'varchar' },
    eventType: { name: 'event_type', type: 'varchar' },
    subscriptionId: { name: 'subscription_id', type: 'bigint', nullable: true },
    userId: { name: 'user_id', type: 'bigint', nullable: true },
    payload: { type: 'jsonb' },
    processed: { type: 'boolean' },
    processedAt: { name: 'processed_at', type: 'timestamp', nullable: true },
    error: { type: 'text', nullable: true },
    createdAt: { name: 'created_at', type: 'timestamp' },
  },
});

interface BillingCustomerRow {
  id: number;
  userId: number;
  gatewayName: string;
  gatewayCustomerId: string;
  createdAt: Date;
}

const BillingCustomerEntity = new EntitySchema<BillingCustomerRow>({
  name: 'BillingCustomer',
  tableName: 'billing_customers',
  columns: {
    id: { type: 'bigint', primary: true, generated: 'increment' },
    userId: { name: 'user_id', type: 'bigint' },
    gatewayName: { name: 'gateway_name', type: 'varchar' },
    gatewayCustomerId: { name: 'gateway_customer_id', type: 'varchar' },
    createdAt: { name: 'created_at', type: 'timestamptz' },
  },
});

const PLANS_ENTITIES = [PlanEntity, SubscriptionEntity, PaymentEventEntity, BillingCustomerEntity] as const;

export {
  BillingCustomerEntity,
  type BillingCustomerRow,
  PaymentEventEntity,
  type PaymentEventRow,
  PLANS_ENTITIES,
  PlanEntity,
  type PlanRow,
  SubscriptionEntity,
  type SubscriptionRow,
};
