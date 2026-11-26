import type { PlanChanges, PlanFeatures } from '@modules/plans/domain/models/Plan';

/** The response model of a plan. */
interface PlanOutput {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  priceCents: number;
  currency: string;
  billingInterval: string;
  features: PlanFeatures;
  active: boolean;
  sortOrder: number;
  gatewayPriceId: string | null;
  gatewayName: string;
  createdAt: Date;
  updatedAt: Date | null;
}

interface CreatePlanInput {
  name: string;
  slug: string;
  description?: string;
  priceCents?: number;
  currency?: string;
  billingInterval: string;
  /** Must be a JSON object; validated by the domain. */
  features?: unknown;
  sortOrder?: number;
  gatewayPriceId?: string;
}

/** Identifies a plan and the fields to change (`undefined` = keep). */
interface UpdatePlanInput {
  planId: number;
  changes: PlanChanges;
}

interface DeletePlanInput {
  planId: number;
}

interface GetPlanInput {
  slug: string;
}

export type { CreatePlanInput, DeletePlanInput, GetPlanInput, PlanOutput, UpdatePlanInput };
