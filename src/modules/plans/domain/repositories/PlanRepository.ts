import type { Plan } from '../models/Plan';

/** Stores the plan catalog. Lookups throw NOT_FOUND (`PlansErrors.planNotFound`), never return null. */
interface PlanRepository {
  /** Returns the plan as persisted (id filled). CONFLICT when the slug is taken. */
  add(plan: Plan): Promise<Plan>;
  /** Returns the plan as persisted (updatedAt filled). */
  save(plan: Plan): Promise<Plan>;
  getById(id: number): Promise<Plan>;
  getBySlug(slug: string): Promise<Plan>;
  /** Active plans in catalog order (sort_order). */
  listActive(): Promise<Plan[]>;
}

export type { PlanRepository };
