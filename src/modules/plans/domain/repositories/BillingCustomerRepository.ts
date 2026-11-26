import type { BillingCustomer } from '../models/BillingCustomer';

/** Stores the gateway customer of each user. */
interface BillingCustomerRepository {
  /** NOT_FOUND when the user has no customer at that gateway yet. */
  find(userId: number, gatewayName: string): Promise<BillingCustomer>;
  add(customer: BillingCustomer): Promise<void>;
}

export type { BillingCustomerRepository };
