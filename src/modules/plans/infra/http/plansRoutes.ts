import type { PlansController } from '@modules/plans/infra/http/controller/PlansController';
import type { WebhookController } from '@modules/plans/infra/http/controller/WebhookController';
import {
  checkoutResponse,
  createBillingPortalBody,
  createPlanBody,
  gatewayParams,
  planIdParams,
  planResponse,
  planSlugParams,
  portalResponse,
  refundPaymentBody,
  refundResponse,
  subscribeBody,
  subscriptionIdParams,
  subscriptionResponse,
  subscriptionStatusResponse,
  updatePaymentMethodBody,
  updatePlanBody,
} from '@modules/plans/infra/http/schemas/planSchemas';
import { type Authenticator, requireAdmin } from '@shared/infra/http/auth/httpAuth';
import {
  BadRequestResponse,
  ConflictResponse,
  ForbiddenResponse,
  InternalErrorResponse,
  MessageResponse,
  NotFoundResponse,
  UnauthorizedResponse,
} from '@shared/infra/http/schemas/errorSchemas';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';

const bearer = [{ bearerAuth: [] }];
const authenticated = { 401: UnauthorizedResponse };
const administrative = { 401: UnauthorizedResponse, 403: ForbiddenResponse };

/** Plan catalog, subscriptions and the gateway webhook. */
function plansRoutes(
  plans: PlansController,
  webhooks: WebhookController,
  auth: Authenticator,
): FastifyPluginCallbackZod {
  return (app, _options, done) => {
    const admin = [auth.required, requireAdmin];

    // Plan catalog: public reads, administrative writes.
    app.get(
      '/api/plans',
      {
        schema: { summary: 'List the active plans', tags: ['Plans'], response: { 200: z.array(planResponse) } },
      },
      plans.listPlans.bind(plans),
    );

    app.get(
      '/api/plans/:slug',
      {
        schema: {
          summary: 'Find a plan by slug',
          tags: ['Plans'],
          params: planSlugParams,
          response: { 200: planResponse, 404: NotFoundResponse },
        },
      },
      plans.getPlan.bind(plans),
    );

    app.post(
      '/api/plans',
      {
        onRequest: admin,
        schema: {
          summary: 'Create a plan (admin)',
          tags: ['Plans'],
          security: bearer,
          body: createPlanBody,
          response: { 201: planResponse, 400: BadRequestResponse, 409: ConflictResponse, ...administrative },
        },
      },
      plans.createPlan.bind(plans),
    );

    app.put(
      '/api/plans/:id',
      {
        onRequest: admin,
        schema: {
          summary: 'Update a plan (admin)',
          tags: ['Plans'],
          security: bearer,
          params: planIdParams,
          body: updatePlanBody,
          response: { 200: planResponse, 400: BadRequestResponse, 404: NotFoundResponse, ...administrative },
        },
      },
      plans.updatePlan.bind(plans),
    );

    app.delete(
      '/api/plans/:id',
      {
        onRequest: admin,
        schema: {
          summary: 'Deactivate a plan (admin, soft delete)',
          tags: ['Plans'],
          security: bearer,
          params: planIdParams,
          response: { 404: NotFoundResponse, ...administrative },
        },
      },
      plans.deletePlan.bind(plans),
    );

    // Subscriptions of the authenticated user.
    app.post(
      '/api/subscriptions/checkout',
      {
        onRequest: [auth.required],
        schema: {
          summary: 'Start a checkout at the payment gateway (return URLs must be on ALLOWED_RETURN_ORIGINS)',
          tags: ['Subscriptions'],
          security: bearer,
          body: subscribeBody,
          response: {
            200: checkoutResponse,
            400: BadRequestResponse,
            404: NotFoundResponse,
            409: ConflictResponse,
            500: InternalErrorResponse,
            ...authenticated,
          },
        },
      },
      plans.subscribe.bind(plans),
    );

    app.get(
      '/api/subscriptions/me',
      {
        onRequest: [auth.required],
        schema: {
          summary: 'Active subscription of the authenticated user, with its plan',
          tags: ['Subscriptions'],
          security: bearer,
          response: { 200: subscriptionResponse, 404: NotFoundResponse, ...authenticated },
        },
      },
      plans.getSubscription.bind(plans),
    );

    app.post(
      '/api/subscriptions/cancel',
      {
        onRequest: [auth.required],
        schema: {
          summary: 'Cancel the active subscription',
          tags: ['Subscriptions'],
          security: bearer,
          response: { 200: MessageResponse, 404: NotFoundResponse, 500: InternalErrorResponse, ...authenticated },
        },
      },
      plans.cancelSubscription.bind(plans),
    );

    app.post(
      '/api/subscriptions/me/payment-method',
      {
        onRequest: [auth.required],
        schema: {
          summary: 'Replace the default payment method',
          tags: ['Subscriptions'],
          security: bearer,
          body: updatePaymentMethodBody,
          response: { 200: MessageResponse, 400: BadRequestResponse, 404: NotFoundResponse, ...authenticated },
        },
      },
      plans.updatePaymentMethod.bind(plans),
    );

    app.get(
      '/api/subscriptions/me/status',
      {
        onRequest: [auth.required],
        schema: {
          summary: 'Live subscription state at the gateway',
          tags: ['Subscriptions'],
          security: bearer,
          response: { 200: subscriptionStatusResponse, 404: NotFoundResponse, ...authenticated },
        },
      },
      plans.getSubscriptionStatus.bind(plans),
    );

    app.post(
      '/api/subscriptions/me/portal',
      {
        onRequest: [auth.required],
        schema: {
          summary: 'Open a session of the gateway billing portal',
          tags: ['Subscriptions'],
          security: bearer,
          body: createBillingPortalBody,
          response: { 200: portalResponse, 400: BadRequestResponse, 404: NotFoundResponse, ...authenticated },
        },
      },
      plans.createBillingPortal.bind(plans),
    );

    app.post(
      '/api/subscriptions/:id/refund',
      {
        onRequest: admin,
        schema: {
          summary: 'Refund a charge of a subscription (admin)',
          tags: ['Subscriptions'],
          security: bearer,
          params: subscriptionIdParams,
          body: refundPaymentBody,
          response: { 200: refundResponse, 400: BadRequestResponse, 404: NotFoundResponse, ...administrative },
        },
      },
      plans.refundPayment.bind(plans),
    );

    // Gateway webhook: authenticated by the gateway signature over the raw body, so it gets its own
    // scope where every content type is read as a Buffer (the JSON parser of the other routes is untouched).
    app.register(async scope => {
      scope.removeAllContentTypeParsers();
      scope.addContentTypeParser('*', { parseAs: 'buffer' }, (_request, body, done) => done(null, body));

      scope.post(
        '/api/webhooks/:gateway',
        {
          schema: {
            summary: 'Payment gateway webhook',
            description: 'Verified with the gateway signature header (e.g. Stripe-Signature).',
            tags: ['Webhooks'],
            params: gatewayParams,
            response: { 400: BadRequestResponse, 404: NotFoundResponse },
          },
        },
        webhooks.handle.bind(webhooks),
      );
    });

    done();
  };
}

export { plansRoutes };
