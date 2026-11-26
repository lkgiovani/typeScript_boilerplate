const PLANS_DEPENDENCIES = {
  /** Ports implemented by modules/payments (domain/providers/PaymentGateway.ts). */
  PaymentGateway: Symbol.for('plans.PaymentGateway'),
  WebhookParser: Symbol.for('plans.WebhookParser'),

  PlanRepository: Symbol.for('plans.PlanRepository'),
  SubscriptionRepository: Symbol.for('plans.SubscriptionRepository'),
  PaymentEventRepository: Symbol.for('plans.PaymentEventRepository'),
  BillingCustomerRepository: Symbol.for('plans.BillingCustomerRepository'),

  CreatePlanUseCase: Symbol.for('plans.CreatePlanUseCase'),
  UpdatePlanUseCase: Symbol.for('plans.UpdatePlanUseCase'),
  ListPlansUseCase: Symbol.for('plans.ListPlansUseCase'),
  GetPlanUseCase: Symbol.for('plans.GetPlanUseCase'),
  DeletePlanUseCase: Symbol.for('plans.DeletePlanUseCase'),
  SubscribeUseCase: Symbol.for('plans.SubscribeUseCase'),
  GetSubscriptionUseCase: Symbol.for('plans.GetSubscriptionUseCase'),
  CancelSubscriptionUseCase: Symbol.for('plans.CancelSubscriptionUseCase'),
  GetSubscriptionStatusUseCase: Symbol.for('plans.GetSubscriptionStatusUseCase'),
  UpdatePaymentMethodUseCase: Symbol.for('plans.UpdatePaymentMethodUseCase'),
  CreateBillingPortalUseCase: Symbol.for('plans.CreateBillingPortalUseCase'),
  RefundPaymentUseCase: Symbol.for('plans.RefundPaymentUseCase'),
  CheckFeatureAccessUseCase: Symbol.for('plans.CheckFeatureAccessUseCase'),
  HandleWebhookUseCase: Symbol.for('plans.HandleWebhookUseCase'),

  PlansController: Symbol.for('plans.PlansController'),
  WebhookController: Symbol.for('plans.WebhookController'),
  /** Plan-based feature gating for the app's own routes (infra/http/FeatureGate.ts). */
  FeatureGate: Symbol.for('plans.FeatureGate'),
} as const;

export { PLANS_DEPENDENCIES };
