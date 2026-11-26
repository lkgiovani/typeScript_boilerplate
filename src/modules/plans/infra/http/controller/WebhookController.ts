import type { HandleWebhookInput } from '@modules/plans/application/usecases/DTOs/SubscriptionDTOs';
import { PlansErrors } from '@modules/plans/domain/errors';
import type { GatewayEvent, WebhookParser } from '@modules/plans/domain/providers/PaymentGateway';
import type { gatewayParams } from '@modules/plans/infra/http/schemas/planSchemas';
import type { UseCase } from '@shared/application/UseCase';
import { trace } from '@shared/infra/decorators/trace';
import type { TypedRequest } from '@shared/infra/http/types';
import type { FastifyReply } from 'fastify';

/**
 * Receives POST /api/webhooks/:gateway. Only the active gateway is served; any other name is not
 * registered (404). The body arrives raw (a Buffer) because the signature covers the exact bytes.
 */
class WebhookController {
  constructor(
    private readonly handleWebhook: UseCase<HandleWebhookInput, void>,
    private readonly parser: WebhookParser,
  ) {}

  @trace()
  async handle(request: TypedRequest<{ params: typeof gatewayParams }>, reply: FastifyReply) {
    const requested = request.params.gateway;
    if (requested !== this.parser.name) throw PlansErrors.gatewayNotRegistered(requested);

    const payload = request.body;
    if (!(payload instanceof Uint8Array) || payload.length === 0) throw PlansErrors.emptyWebhookPayload();

    const signature = request.headers[this.parser.signatureHeader.toLowerCase()];
    if (typeof signature !== 'string' || signature === '') throw PlansErrors.missingWebhookSignature();

    let event: GatewayEvent;
    try {
      event = await this.parser.parseEvent(payload, signature);
    } catch (error) {
      throw PlansErrors.invalidWebhookSignature().withCause(error);
    }

    await this.handleWebhook.execute({ gatewayName: this.parser.name, event });
    return reply.status(200).send();
  }
}

export { WebhookController };
