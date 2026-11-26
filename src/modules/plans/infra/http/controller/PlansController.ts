import type {
  CreatePlanInput,
  DeletePlanInput,
  GetPlanInput,
  PlanOutput,
  UpdatePlanInput,
} from '@modules/plans/application/usecases/DTOs/PlanDTOs';
import type {
  CreateBillingPortalInput,
  CreateBillingPortalOutput,
  GetSubscriptionStatusOutput,
  RefundPaymentInput,
  RefundPaymentOutput,
  SubscribeInput,
  SubscribeOutput,
  SubscriptionOutput,
  UpdatePaymentMethodInput,
  UserSubscriptionInput,
} from '@modules/plans/application/usecases/DTOs/SubscriptionDTOs';
import { PlansErrors } from '@modules/plans/domain/errors';
import {
  presentCheckout,
  presentPlan,
  presentPortal,
  presentRefund,
  presentSubscription,
  presentSubscriptionStatus,
} from '@modules/plans/infra/http/presenters/planPresenter';
import type {
  createBillingPortalBody,
  createPlanBody,
  planIdParams,
  planSlugParams,
  refundPaymentBody,
  subscribeBody,
  subscriptionIdParams,
  updatePaymentMethodBody,
  updatePlanBody,
} from '@modules/plans/infra/http/schemas/planSchemas';
import type { UseCase } from '@shared/application/UseCase';
import { trace } from '@shared/infra/decorators/trace';
import { principalOf } from '@shared/infra/http/auth/httpAuth';
import type { TypedRequest } from '@shared/infra/http/types';
import type { FastifyReply, FastifyRequest } from 'fastify';

interface PlansUseCases {
  createPlan: UseCase<CreatePlanInput, PlanOutput>;
  updatePlan: UseCase<UpdatePlanInput, PlanOutput>;
  listPlans: UseCase<void, PlanOutput[]>;
  getPlan: UseCase<GetPlanInput, PlanOutput>;
  deletePlan: UseCase<DeletePlanInput, void>;
  subscribe: UseCase<SubscribeInput, SubscribeOutput>;
  getSubscription: UseCase<UserSubscriptionInput, SubscriptionOutput>;
  cancelSubscription: UseCase<UserSubscriptionInput, void>;
  updatePaymentMethod: UseCase<UpdatePaymentMethodInput, void>;
  refundPayment: UseCase<RefundPaymentInput, RefundPaymentOutput>;
  createBillingPortal: UseCase<CreateBillingPortalInput, CreateBillingPortalOutput>;
  getSubscriptionStatus: UseCase<UserSubscriptionInput, GetSubscriptionStatusOutput>;
}

/** The caller of a subscription route (they all run after `Authenticator.required`). */
function callerId(request: FastifyRequest): number {
  const principal = principalOf(request);
  if (!principal) throw PlansErrors.authRequired();
  return principal.userId;
}

/** Translates HTTP requests into plan and subscription use case calls. */
class PlansController {
  constructor(private readonly useCases: PlansUseCases) {}

  /** POST /api/plans (admin) */
  @trace()
  async createPlan(request: TypedRequest<{ body: typeof createPlanBody }>, reply: FastifyReply) {
    const { body } = request;
    const plan = await this.useCases.createPlan.execute({
      name: body.name,
      slug: body.slug,
      description: body.description,
      priceCents: body.price_cents,
      currency: body.currency,
      billingInterval: body.billing_interval,
      features: body.features,
      sortOrder: body.sort_order,
      gatewayPriceId: body.gateway_price_id,
    });
    return reply.status(201).send(presentPlan(plan));
  }

  /** PUT /api/plans/:id (admin) */
  @trace()
  async updatePlan(
    request: TypedRequest<{ params: typeof planIdParams; body: typeof updatePlanBody }>,
    reply: FastifyReply,
  ) {
    const { body } = request;
    const plan = await this.useCases.updatePlan.execute({
      planId: request.params.id,
      changes: {
        name: body.name,
        description: body.description,
        priceCents: body.price_cents,
        currency: body.currency,
        billingInterval: body.billing_interval,
        features: body.features,
        active: body.active,
        sortOrder: body.sort_order,
        gatewayPriceId: body.gateway_price_id,
      },
    });
    return reply.send(presentPlan(plan));
  }

  /** GET /api/plans */
  @trace()
  async listPlans(_request: FastifyRequest, reply: FastifyReply) {
    const plans = await this.useCases.listPlans.execute();
    return reply.send(plans.map(presentPlan));
  }

  /** GET /api/plans/:slug */
  @trace()
  async getPlan(request: TypedRequest<{ params: typeof planSlugParams }>, reply: FastifyReply) {
    return reply.send(presentPlan(await this.useCases.getPlan.execute({ slug: request.params.slug })));
  }

  /** DELETE /api/plans/:id (admin) */
  @trace()
  async deletePlan(request: TypedRequest<{ params: typeof planIdParams }>, reply: FastifyReply) {
    await this.useCases.deletePlan.execute({ planId: request.params.id });
    return reply.status(204).send();
  }

  /** POST /api/subscriptions/checkout */
  @trace()
  async subscribe(request: TypedRequest<{ body: typeof subscribeBody }>, reply: FastifyReply) {
    const session = await this.useCases.subscribe.execute({
      userId: callerId(request),
      planSlug: request.body.plan_slug,
      successUrl: request.body.success_url,
      cancelUrl: request.body.cancel_url,
    });
    return reply.send(presentCheckout(session));
  }

  /** GET /api/subscriptions/me */
  @trace()
  async getSubscription(request: FastifyRequest, reply: FastifyReply) {
    const subscription = await this.useCases.getSubscription.execute({ userId: callerId(request) });
    return reply.send(presentSubscription(subscription));
  }

  /** POST /api/subscriptions/cancel */
  @trace()
  async cancelSubscription(request: FastifyRequest, reply: FastifyReply) {
    await this.useCases.cancelSubscription.execute({ userId: callerId(request) });
    return reply.send({ message: 'subscription canceled' });
  }

  /** POST /api/subscriptions/me/payment-method */
  @trace()
  async updatePaymentMethod(request: TypedRequest<{ body: typeof updatePaymentMethodBody }>, reply: FastifyReply) {
    const userId = callerId(request);
    if (!request.body.payment_method_id) throw PlansErrors.invalidRequestBody();

    await this.useCases.updatePaymentMethod.execute({ userId, paymentMethodId: request.body.payment_method_id });
    return reply.send({ message: 'payment method updated' });
  }

  /** POST /api/subscriptions/:id/refund (admin) */
  @trace()
  async refundPayment(
    request: TypedRequest<{ params: typeof subscriptionIdParams; body: typeof refundPaymentBody }>,
    reply: FastifyReply,
  ) {
    if (!request.body.charge_id) throw PlansErrors.invalidRequestBody();

    const refund = await this.useCases.refundPayment.execute({
      subscriptionId: request.params.id,
      chargeId: request.body.charge_id,
      amountCents: request.body.amount_cents,
      reason: request.body.reason,
    });
    return reply.send(presentRefund(refund));
  }

  /** POST /api/subscriptions/me/portal */
  @trace()
  async createBillingPortal(request: TypedRequest<{ body: typeof createBillingPortalBody }>, reply: FastifyReply) {
    const userId = callerId(request);
    if (!request.body.return_url) throw PlansErrors.invalidRequestBody();

    const portal = await this.useCases.createBillingPortal.execute({ userId, returnUrl: request.body.return_url });
    return reply.send(presentPortal(portal));
  }

  /** GET /api/subscriptions/me/status */
  @trace()
  async getSubscriptionStatus(request: FastifyRequest, reply: FastifyReply) {
    const status = await this.useCases.getSubscriptionStatus.execute({ userId: callerId(request) });
    return reply.send(presentSubscriptionStatus(status));
  }
}

export { PlansController, type PlansUseCases };
