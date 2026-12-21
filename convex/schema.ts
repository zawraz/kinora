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

  // A coach's invitation, shared as a link and as a QR code. One per coach, for any number of
  // clients; a new code replaces the old one, which then stops working.
  invitations: defineTable({
    coachId: v.id('users'),
    code: v.string(),
  })
    .index('by_coachId', ['coachId'])
    .index('by_code', ['code']),

  // Who trains with whom. Ended rows stay as history; a client has at most one row that has not
  // ended.
  coachings: defineTable({
    coachId: v.id('users'),
    clientId: v.id('users'),
    endedAt: v.optional(v.number()),
  })
    .index('by_coachId_and_endedAt', ['coachId', 'endedAt'])
    .index('by_clientId_and_endedAt', ['clientId', 'endedAt']),
})
