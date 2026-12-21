import { v } from 'convex/values'
import { query } from './_generated/server'

/** Answers when the backend is deployed and reachable. */
export const get = query({
  args: {},
  returns: v.literal('ok'),
  handler: async () => 'ok' as const,
})
