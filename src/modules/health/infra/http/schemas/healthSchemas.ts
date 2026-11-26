import { HealthStatus } from '@modules/health/domain/enums/HealthStatus';
import { z } from 'zod';

const healthStatusSchema = z.enum(HealthStatus);

const healthResponseSchema = z.object({
  status: healthStatusSchema,
  timestamp: z.iso.datetime(),
  uptime: z.number(),
});

const readinessResponseSchema = z.object({
  status: healthStatusSchema,
  components: z.record(z.string(), z.object({ status: healthStatusSchema })),
});

type HealthResponse = z.infer<typeof healthResponseSchema>;
type ReadinessResponse = z.infer<typeof readinessResponseSchema>;

export { type HealthResponse, healthResponseSchema, type ReadinessResponse, readinessResponseSchema };
