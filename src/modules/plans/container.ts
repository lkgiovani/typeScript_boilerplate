import { paymentsConfig } from '@config/payments';
import { CancelSubscriptionUseCase } from '@modules/plans/application/usecases/CancelSubscriptionUseCase';
import { CheckFeatureAccessUseCase } from '@modules/plans/application/usecases/CheckFeatureAccessUseCase';
import { CreateBillingPortalUseCase } from '@modules/plans/application/usecases/CreateBillingPortalUseCase';
import { CreatePlanUseCase } from '@modules/plans/application/usecases/CreatePlanUseCase';
import { DeletePlanUseCase } from '@modules/plans/application/usecases/DeletePlanUseCase';
import type {
  CreatePlanInput,
  DeletePlanInput,
  GetPlanInput,
  PlanOutput,
  UpdatePlanInput,
} from '@modules/plans/application/usecases/DTOs/PlanDTOs';
import type {
  CheckFeatureAccessInput,
  CheckFeatureAccessOutput,
  CreateBillingPortalInput,
  CreateBillingPortalOutput,
  GetSubscriptionStatusOutput,
  HandleWebhookInput,
  RefundPaymentInput,
  RefundPaymentOutput,
  SubscribeInput,
  SubscribeOutput,
  SubscriptionOutput,
  UpdatePaymentMethodInput,
  UserSubscriptionInput,
} from '@modules/plans/application/usecases/DTOs/SubscriptionDTOs';
import { GetPlanUseCase } from '@modules/plans/application/usecases/GetPlanUseCase';
import { GetSubscriptionStatusUseCase } from '@modules/plans/application/usecases/GetSubscriptionStatusUseCase';
import { GetSubscriptionUseCase } from '@modules/plans/application/usecases/GetSubscriptionUseCase';
import { HandleWebhookUseCase } from '@modules/plans/application/usecases/HandleWebhookUseCase';
import { ListPlansUseCase } from '@modules/plans/application/usecases/ListPlansUseCase';
import { RefundPaymentUseCase } from '@modules/plans/application/usecases/RefundPaymentUseCase';
import { SubscribeUseCase } from '@modules/plans/application/usecases/SubscribeUseCase';
import { UpdatePaymentMethodUseCase } from '@modules/plans/application/usecases/UpdatePaymentMethodUseCase';
import { UpdatePlanUseCase } from '@modules/plans/application/usecases/UpdatePlanUseCase';
import { ReturnUrlPolicy } from '@modules/plans/domain/models/ReturnUrlPolicy';
import type { PaymentGateway, WebhookParser } from '@modules/plans/domain/providers/PaymentGateway';
import type { BillingCustomerRepository } from '@modules/plans/domain/repositories/BillingCustomerRepository';
import type { PaymentEventRepository } from '@modules/plans/domain/repositories/PaymentEventRepository';
import type { PlanRepository } from '@modules/plans/domain/repositories/PlanRepository';
import type { SubscriptionRepository } from '@modules/plans/domain/repositories/SubscriptionRepository';
import { PlansController } from '@modules/plans/infra/http/controller/PlansController';
import { WebhookController } from '@modules/plans/infra/http/controller/WebhookController';
import { FeatureGate } from '@modules/plans/infra/http/FeatureGate';
import { PLANS_ENTITIES } from '@modules/plans/infra/persistence/typeOrm/PlansEntities';
import { TypeORMBillingCustomerRepository } from '@modules/plans/infra/persistence/typeOrm/TypeORMBillingCustomerRepository';
import { TypeORMPaymentEventRepository } from '@modules/plans/infra/persistence/typeOrm/TypeORMPaymentEventRepository';
import { TypeORMPlanRepository } from '@modules/plans/infra/persistence/typeOrm/TypeORMPlanRepository';
import { TypeORMSubscriptionRepository } from '@modules/plans/infra/persistence/typeOrm/TypeORMSubscriptionRepository';
import { PLANS_DEPENDENCIES as PLANS } from '@modules/plans/token';
import type { Accounts } from '@modules/users/contract/Accounts';
import { USERS_DEPENDENCIES } from '@modules/users/token';
import type { UseCase } from '@shared/application/UseCase';
import { useCaseProvider } from '@shared/container';
import type { LoggerProvider } from '@shared/domain/providers/LoggerProvider/LoggerProvider';
import type { TxManager } from '@shared/domain/providers/TxManager/TxManager';
import { SHARED_DEPENDENCIES } from '@shared/token';
import { container, type DependencyContainer } from 'tsyringe';
import type { DataSource, EntitySchema } from 'typeorm';

// Wiring of the module. Only this file knows the concrete classes; use cases stay framework-free.
// The gateway ports (PLANS.PaymentGateway / WebhookParser) are registered by modules/payments.

for (const entity of PLANS_ENTITIES) {
  container.register<EntitySchema>(SHARED_DEPENDENCIES.EntitySchema, { useValue: entity as EntitySchema });
}

const dataSource = (c: DependencyContainer) => c.resolve<DataSource>(SHARED_DEPENDENCIES.DataSource);
const plans = (c: DependencyContainer) => c.resolve<PlanRepository>(PLANS.PlanRepository);
const subscriptions = (c: DependencyContainer) => c.resolve<SubscriptionRepository>(PLANS.SubscriptionRepository);
const gateway = (c: DependencyContainer) => c.resolve<PaymentGateway>(PLANS.PaymentGateway);
const logger = (c: DependencyContainer) => c.resolve<LoggerProvider>(SHARED_DEPENDENCIES.Logger);
const returnUrls = new ReturnUrlPolicy(paymentsConfig.allowedReturnOrigins);

container.register<PlanRepository>(PLANS.PlanRepository, {
  useFactory: c => new TypeORMPlanRepository(dataSource(c)),
});
container.register<SubscriptionRepository>(PLANS.SubscriptionRepository, {
  useFactory: c => new TypeORMSubscriptionRepository(dataSource(c)),
});
container.register<PaymentEventRepository>(PLANS.PaymentEventRepository, {
  useFactory: c => new TypeORMPaymentEventRepository(dataSource(c)),
});
container.register<BillingCustomerRepository>(PLANS.BillingCustomerRepository, {
  useFactory: c => new TypeORMBillingCustomerRepository(dataSource(c)),
});

container.register<UseCase<CreatePlanInput, PlanOutput>>(
  PLANS.CreatePlanUseCase,
  useCaseProvider('plans.create_plan', c => new CreatePlanUseCase(plans(c), gateway(c))),
);
container.register<UseCase<UpdatePlanInput, PlanOutput>>(
  PLANS.UpdatePlanUseCase,
  useCaseProvider('plans.update_plan', c => new UpdatePlanUseCase(plans(c))),
);
container.register<UseCase<void, PlanOutput[]>>(
  PLANS.ListPlansUseCase,
  useCaseProvider('plans.list_plans', c => new ListPlansUseCase(plans(c))),
);
container.register<UseCase<GetPlanInput, PlanOutput>>(
  PLANS.GetPlanUseCase,
  useCaseProvider('plans.get_plan', c => new GetPlanUseCase(plans(c))),
);
container.register<UseCase<DeletePlanInput, void>>(
  PLANS.DeletePlanUseCase,
  useCaseProvider('plans.delete_plan', c => new DeletePlanUseCase(plans(c))),
);
container.register<UseCase<SubscribeInput, SubscribeOutput>>(
  PLANS.SubscribeUseCase,
  useCaseProvider(
    'plans.subscribe',
    c =>
      new SubscribeUseCase(
        plans(c),
        subscriptions(c),
        c.resolve<BillingCustomerRepository>(PLANS.BillingCustomerRepository),
        c.resolve<Accounts>(USERS_DEPENDENCIES.Accounts),
        gateway(c),
        returnUrls,
        logger(c),
      ),
  ),
);
container.register<UseCase<UserSubscriptionInput, SubscriptionOutput>>(
  PLANS.GetSubscriptionUseCase,
  useCaseProvider('plans.get_subscription', c => new GetSubscriptionUseCase(subscriptions(c), plans(c))),
);
container.register<UseCase<UserSubscriptionInput, void>>(
  PLANS.CancelSubscriptionUseCase,
  useCaseProvider(
    'plans.cancel_subscription',
    c =>
      new CancelSubscriptionUseCase(
        subscriptions(c),
        gateway(c),
        c.resolve<LoggerProvider>(SHARED_DEPENDENCIES.Logger),
      ),
  ),
);
container.register<UseCase<UserSubscriptionInput, GetSubscriptionStatusOutput>>(
  PLANS.GetSubscriptionStatusUseCase,
  useCaseProvider('plans.get_subscription_status', c => new GetSubscriptionStatusUseCase(subscriptions(c), gateway(c))),
);
container.register<UseCase<UpdatePaymentMethodInput, void>>(
  PLANS.UpdatePaymentMethodUseCase,
  useCaseProvider('plans.update_payment_method', c => new UpdatePaymentMethodUseCase(subscriptions(c), gateway(c))),
);
container.register<UseCase<CreateBillingPortalInput, CreateBillingPortalOutput>>(
  PLANS.CreateBillingPortalUseCase,
  useCaseProvider(
    'plans.create_billing_portal',
    c => new CreateBillingPortalUseCase(subscriptions(c), gateway(c), returnUrls),
  ),
);
container.register<UseCase<RefundPaymentInput, RefundPaymentOutput>>(
  PLANS.RefundPaymentUseCase,
  useCaseProvider('plans.refund_payment', c => new RefundPaymentUseCase(subscriptions(c), gateway(c))),
);
container.register<UseCase<CheckFeatureAccessInput, CheckFeatureAccessOutput>>(
  PLANS.CheckFeatureAccessUseCase,
  useCaseProvider('plans.check_feature_access', c => new CheckFeatureAccessUseCase(subscriptions(c), plans(c))),
);
container.register<UseCase<HandleWebhookInput, void>>(
  PLANS.HandleWebhookUseCase,
  useCaseProvider(
    'plans.handle_webhook',
    c =>
      new HandleWebhookUseCase(
        subscriptions(c),
        c.resolve<PaymentEventRepository>(PLANS.PaymentEventRepository),
        c.resolve<TxManager>(SHARED_DEPENDENCIES.TxManager),
        c.resolve<LoggerProvider>(SHARED_DEPENDENCIES.Logger),
      ),
  ),
);

container.register<PlansController>(PLANS.PlansController, {
  useFactory: c =>
    new PlansController({
      createPlan: c.resolve(PLANS.CreatePlanUseCase),
      updatePlan: c.resolve(PLANS.UpdatePlanUseCase),
      listPlans: c.resolve(PLANS.ListPlansUseCase),
      getPlan: c.resolve(PLANS.GetPlanUseCase),
      deletePlan: c.resolve(PLANS.DeletePlanUseCase),
      subscribe: c.resolve(PLANS.SubscribeUseCase),
      getSubscription: c.resolve(PLANS.GetSubscriptionUseCase),
      cancelSubscription: c.resolve(PLANS.CancelSubscriptionUseCase),
      updatePaymentMethod: c.resolve(PLANS.UpdatePaymentMethodUseCase),
      refundPayment: c.resolve(PLANS.RefundPaymentUseCase),
      createBillingPortal: c.resolve(PLANS.CreateBillingPortalUseCase),
      getSubscriptionStatus: c.resolve(PLANS.GetSubscriptionStatusUseCase),
    }),
});

container.register<WebhookController>(PLANS.WebhookController, {
  useFactory: c =>
    new WebhookController(c.resolve(PLANS.HandleWebhookUseCase), c.resolve<WebhookParser>(PLANS.WebhookParser)),
});

container.register<FeatureGate>(PLANS.FeatureGate, {
  useFactory: c => new FeatureGate(c.resolve(PLANS.CheckFeatureAccessUseCase)),
});
