import { ConvexError } from 'convex/values'

/** Whether a change failed only because the client has as many current goals as they can. */
export const isTooManyGoals = (error: unknown) => error instanceof ConvexError && error.data?.code === 'TOO_MANY_GOALS'
