import { PlansErrors } from '../errors';

/** How often a plan is charged. */
enum BillingInterval {
  Monthly = 'monthly',
  Yearly = 'yearly',
  Lifetime = 'lifetime',
}

/** Used when a plan is created without a currency. */
const DEFAULT_CURRENCY = 'BRL';

/** The features a plan grants, as a JSON object (`{ "export": true, "seats": 5 }`). */
type PlanFeatures = Record<string, unknown>;

function parseBillingInterval(raw: string): BillingInterval {
  const interval = Object.values(BillingInterval).find(value => value === raw);
  if (!interval) throw PlansErrors.invalidBillingInterval();
  return interval;
}

/** Ensures features is a JSON object; `{}` when absent. */
function normalizeFeatures(raw: unknown): PlanFeatures {
  if (raw === undefined) return {};
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) throw PlansErrors.invalidPlanFeatures();
  return raw as PlanFeatures;
}

/** The persisted state of a Plan. */
interface PlanSnapshot {
  id: number;
  name: string;
  slug: string;
  description: string | null;
  priceCents: number;
  currency: string;
  billingInterval: BillingInterval;
  features: PlanFeatures;
  active: boolean;
  sortOrder: number;
  gatewayPriceId: string | null;
  gatewayName: string;
  createdAt: Date;
  updatedAt: Date | null;
}

/** The data needed to create a plan. `billingInterval` and `features` are validated. */
interface NewPlanParams {
  name: string;
  slug: string;
  description?: string | null;
  priceCents?: number;
  currency?: string;
  billingInterval: string;
  features?: unknown;
  sortOrder?: number;
  gatewayPriceId?: string | null;
  /** The gateway that owns `gatewayPriceId`. */
  gatewayName: string;
}

/** A partial update: `undefined` fields are left untouched. */
interface PlanChanges {
  name?: string;
  description?: string;
  priceCents?: number;
  currency?: string;
  billingInterval?: string;
  features?: unknown;
  active?: boolean;
  sortOrder?: number;
  gatewayPriceId?: string;
}

/** A subscription plan offered to users. */
class Plan {
  private constructor(private state: PlanSnapshot) {}

  /** Validates the data and creates an active plan. */
  static create(params: NewPlanParams): Plan {
    if (!params.name) throw PlansErrors.missingPlanName();
    if (!params.slug) throw PlansErrors.missingPlanSlug();
    const billingInterval = parseBillingInterval(params.billingInterval);
    const features = normalizeFeatures(params.features);

    return new Plan({
      id: 0,
      name: params.name,
      slug: params.slug,
      description: params.description ?? null,
      priceCents: params.priceCents ?? 0,
      currency: params.currency || DEFAULT_CURRENCY,
      billingInterval,
      features,
      active: true,
      sortOrder: params.sortOrder ?? 0,
      gatewayPriceId: params.gatewayPriceId ?? null,
      gatewayName: params.gatewayName,
      createdAt: new Date(),
      updatedAt: null,
    });
  }

  /** Rebuilds a plan from storage. For repositories only. */
  static restore(snapshot: PlanSnapshot): Plan {
    return new Plan({ ...snapshot });
  }

  /** The state to be persisted or presented. */
  snapshot(): PlanSnapshot {
    return { ...this.state };
  }

  get id(): number {
    return this.state.id;
  }

  get slug(): string {
    return this.state.slug;
  }

  /** Changes the plan under the same rules that govern its creation. Nothing changes when any field is invalid. */
  apply(changes: PlanChanges): void {
    const next = { ...this.state };

    if (changes.name !== undefined) {
      if (changes.name === '') throw PlansErrors.missingPlanName();
      next.name = changes.name;
    }
    if (changes.billingInterval !== undefined) next.billingInterval = parseBillingInterval(changes.billingInterval);
    if (changes.features !== undefined) next.features = normalizeFeatures(changes.features);
    if (changes.currency !== undefined) {
      if (changes.currency === '') throw PlansErrors.invalidPlanCurrency();
      next.currency = changes.currency;
    }
    if (changes.description !== undefined) next.description = changes.description;
    if (changes.priceCents !== undefined) next.priceCents = changes.priceCents;
    if (changes.active !== undefined) next.active = changes.active;
    if (changes.sortOrder !== undefined) next.sortOrder = changes.sortOrder;
    if (changes.gatewayPriceId !== undefined) next.gatewayPriceId = changes.gatewayPriceId;

    this.state = next;
  }

  /** Takes the plan off the catalog (soft delete). */
  deactivate(): void {
    this.state.active = false;
  }

  get active(): boolean {
    return this.state.active;
  }

  /** The gateway price a checkout must use. A plan taken off the catalog is not sold (NOT_FOUND). */
  checkoutPriceId(): string {
    if (!this.state.active) throw PlansErrors.planNotFound();
    if (!this.state.gatewayPriceId) throw PlansErrors.missingGatewayPrice();
    return this.state.gatewayPriceId;
  }

  /** Whether the plan grants a feature: the key must exist in `features` with a truthy value. */
  hasFeature(feature: string): boolean {
    if (!Object.hasOwn(this.state.features, feature)) return false;
    const value = this.state.features[feature];

    switch (typeof value) {
      case 'boolean':
        return value;
      case 'number':
        return value !== 0;
      case 'string':
        return value !== '' && value !== 'false';
      default:
        return value !== null && value !== undefined;
    }
  }
}

export {
  BillingInterval,
  DEFAULT_CURRENCY,
  type NewPlanParams,
  Plan,
  type PlanChanges,
  type PlanFeatures,
  type PlanSnapshot,
  parseBillingInterval,
};
