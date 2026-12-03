import { ConflictException } from '@shared/domain/exceptions/ConflictException';
import { InternalException } from '@shared/domain/exceptions/InternalException';
import { InvalidArgumentException } from '@shared/domain/exceptions/InvalidArgumentException';
import { NotFoundException } from '@shared/domain/exceptions/NotFoundException';
import { PermissionDeniedException } from '@shared/domain/exceptions/PermissionDeniedException';
import { UnauthenticatedException } from '@shared/domain/exceptions/UnauthenticatedException';
import { ValidationException } from '@shared/domain/exceptions/ValidationException';

/** Every error the plans module raises. A fresh instance per call, so callers may attach a cause. */
const PlansErrors = {
  // Validation
  missingPlanName: () => new InvalidArgumentException('plan name is required'),
  missingPlanSlug: () => new InvalidArgumentException('plan slug is required'),
  invalidBillingInterval: () => new InvalidArgumentException('billing_interval must be monthly, yearly, or lifetime'),
  invalidPlanFeatures: () => new InvalidArgumentException('features must be a JSON object'),
  invalidPlanCurrency: () => new InvalidArgumentException('currency cannot be empty'),
  invalidRequestBody: () => new InvalidArgumentException('invalid request body'),
  alreadySubscribed: () => new InvalidArgumentException('user already has an active subscription'),
  returnUrlNotAllowed: () => new InvalidArgumentException('return URL is not on an allowed origin'),
  chargeNotOfSubscription: () => new InvalidArgumentException('charge does not belong to this subscription'),
  missingGatewayPrice: () => new InvalidArgumentException('plan has no gateway price configured'),
  emptyWebhookPayload: () => new InvalidArgumentException('empty webhook payload'),
  missingWebhookSignature: () => new InvalidArgumentException('missing webhook signature header'),
  invalidWebhookSignature: () => new InvalidArgumentException('invalid webhook signature'),
  invalidGatewayEvent: () => new InvalidArgumentException('invalid gateway event payload'),
  /** A gateway status that leaked past the adapter: rejected, never stored. */
  invalidSubscriptionStatus: (status: string) => new ValidationException(`unknown subscription status "${status}"`),

  // Conflict
  checkoutInProgress: () => new ConflictException('a checkout is already in progress for this user'),

  // Auth
  authRequired: () => new UnauthenticatedException('authentication required'),
  activeSubscriptionRequired: () => new PermissionDeniedException('active subscription required'),
  featureNotInPlan: (feature: string) => new PermissionDeniedException(`plan does not include feature: ${feature}`),

  // Not found
  planNotFound: () => new NotFoundException('Plan not found'),
  activeSubscriptionNotFound: () => new NotFoundException('Active subscription not found'),
  subscriptionNotFound: () => new NotFoundException('Subscription not found'),
  paymentEventNotFound: () => new NotFoundException('Payment event not found'),
  billingCustomerNotFound: () => new NotFoundException('Billing customer not found'),
  customerNotFoundInGateway: () => new NotFoundException('customer not found in payment gateway'),
  gatewayNotRegistered: (name: string) => new NotFoundException(`payment gateway "${name}" not registered`),

  // Internal (reportable): callers attach the gateway/database failure with `withCause`.
  failedToLoadPlan: () => new InternalException('failed to load plan'),
  failedToCreateCustomer: () => new InternalException('failed to create payment customer'),
  failedToCreateCheckout: () => new InternalException('failed to create checkout session'),
  failedToCreateSubscription: () => new InternalException('failed to create subscription record'),
  failedToUpdatePaymentMethod: () => new InternalException('failed to update payment method'),
  failedToCreatePortalSession: () => new InternalException('failed to create billing portal session'),
  failedToRefundPayment: () => new InternalException('failed to refund payment'),
  failedToCancelSubscription: () => new InternalException('failed to cancel subscription at the payment gateway'),
  failedToFetchSubscriptionStatus: () => new InternalException('failed to fetch subscription status from gateway'),
} as const;

export { PlansErrors };
