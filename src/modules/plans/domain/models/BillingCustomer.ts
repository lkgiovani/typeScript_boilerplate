/**
 * Links a user to the customer record a payment gateway keeps for them. It is reused across checkouts,
 * so a user never ends up with duplicate customers at the same gateway.
 */
interface BillingCustomer {
  userId: number;
  gatewayName: string;
  gatewayCustomerId: string;
}

export type { BillingCustomer };
