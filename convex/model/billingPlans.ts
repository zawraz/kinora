import { v, type Infer } from 'convex/values'
import type { Role } from './roles'

// What people pay for. Not to be confused with training plans, which coaches write for clients.
//
// To add a plan: add its id here, describe it in BILLING_PLANS, and name it in src/i18n.
export const vBillingPlanId = v.union(v.literal('free'))
export type BillingPlanId = Infer<typeof vBillingPlanId>

/** `amount` is in the currency's smallest unit (grosze, cents). */
export const vPrice = v.union(
  v.object({ kind: v.literal('free') }),
  v.object({ kind: v.literal('oneTime'), amount: v.number(), currency: v.string() }),
  v.object({
    kind: v.literal('subscription'),
    amount: v.number(),
    currency: v.string(),
    interval: v.union(v.literal('month'), v.literal('year')),
  }),
)

/** How much of each thing a plan includes; null is unlimited. */
export const vLimits = v.object({
  activeClients: v.union(v.number(), v.null()),
})
export type Limits = Infer<typeof vLimits>

export type BillingPlan = {
  /** Who can have it. */
  roles: readonly Role[]
  price: Infer<typeof vPrice>
  limits: Limits
}

export const BILLING_PLANS: Record<BillingPlanId, BillingPlan> = {
  free: {
    roles: ['coach', 'client'],
    price: { kind: 'free' },
    limits: { activeClients: null },
  },
}

/** The plan of everyone who was not given another one. */
export const DEFAULT_BILLING_PLAN: Record<Role, BillingPlanId> = {
  coach: 'free',
  client: 'free',
}

/** Whether one more fits, for someone already using `used`. */
export function hasRoomFor(limits: Limits, limit: keyof Limits, used: number): boolean {
  const max = limits[limit]
  return max === null || used < max
}
