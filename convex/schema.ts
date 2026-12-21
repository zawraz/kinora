import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'
import { vBillingPlanId } from './model/billingPlans'
import { vRole } from './model/roles'

export default defineSchema({
  // Google account ids and sessions live in the Convex Auth components.
  users: defineTable({
    name: v.optional(v.string()),
    /** Chosen right after the first sign-in; missing until then. */
    role: v.optional(vRole),
    /** Admins can switch their role at any time. Checked at every sign-in; see ADMIN_EMAILS. */
    isAdmin: v.optional(v.boolean()),
  }),

  // Who has a billing plan other than the default one. Ended rows stay as history; a user has at
  // most one row that has not ended.
  billingGrants: defineTable({
    userId: v.id('users'),
    planId: vBillingPlanId,
    endedAt: v.optional(v.number()),
  }).index('by_userId_and_endedAt', ['userId', 'endedAt']),
})
