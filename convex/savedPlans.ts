import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { activeCoaching } from './model/coachings'
import { vPlanChange } from './model/planChanges'
import { notify } from './model/notifications'
import { activeProgram, checkNewCycle, finishStep, startNextWhenOver, trainingsIn } from './model/programs'
import { applyUnsaved, discardUnsaved, planned, tellSaved, unsavedChanges } from './model/unsaved'
import { requireTrainingClient } from './model/trainings'
import { authorOf, currentUser, requireCoach, vAuthorGone } from './model/users'

/**
 * Gives the client everything their coach has changed in the plan, all at once. Without anything
 * waiting there is nothing to do: it was pressed twice, or saved on another device.
 */
export const save = mutation({
  args: { clientId: v.id('users') },
  returns: v.null(),
  handler: async (ctx, { clientId }) => {
    await requireTrainingClient(ctx, clientId, 'changePlan')
    const { _id: coachId } = await requireCoach(ctx)
    const program = await activeProgram(ctx, clientId)
    if (!program?.unsaved) return null
    // The client may have gone on since the cycle was changed.
    if (program.unsaved.cycle) await checkNewCycle(ctx, program, planned(program).cycle)
    const changes = await unsavedChanges(ctx, program, coachId)
    // Their very first trainings are no news on top of the plan itself.
    const hadTrainings = (await trainingsIn(ctx, clientId, program)).length > 0
    await applyUnsaved(ctx, program)
    if (hadTrainings) await tellSaved(ctx, { clientId, coachId, changes })
    if (changes.length > 0) await notify(ctx, clientId, 'plan', '/')
    const saved = (await ctx.db.get('programs', program._id))!
    // What was removed may have been the only training left in this step, and a shorter cycle may be over now.
    await finishStep(ctx, clientId, saved)
    await startNextWhenOver(ctx, clientId, saved)
    return null
  },
})

/** Forgets everything the coach has changed and not saved. */
export const discard = mutation({
  args: { clientId: v.id('users') },
  returns: v.null(),
  handler: async (ctx, { clientId }) => {
    await requireTrainingClient(ctx, clientId, 'changePlan')
    const program = await activeProgram(ctx, clientId)
    if (program?.unsaved) await discardUnsaved(ctx, program._id)
    return null
  },
})

/** The coach has read that the client finished the plan before its changes were saved. */
export const seeLost = mutation({
  args: { clientId: v.id('users') },
  returns: v.null(),
  handler: async (ctx, { clientId }) => {
    await requireTrainingClient(ctx, clientId, 'changePlan')
    const coaching = await activeCoaching(ctx, clientId)
    if (coaching?.lostChangesAt !== undefined) await ctx.db.patch('coachings', coaching._id, { lostChangesAt: undefined })
    return null
  },
})

/** What the signed-in client's coach saved last; null when they never did, and for anyone else. */
export const newest = query({
  args: {},
  returns: v.union(
    v.null(),
    v.object({
      id: v.id('savedPlans'),
      coachName: v.union(v.string(), v.null()),
      ...vAuthorGone,
      at: v.number(),
      changes: v.array(vPlanChange),
    }),
  ),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    if (user?.role !== 'client') return null
    const saved = await ctx.db
      .query('savedPlans')
      .withIndex('by_clientId', (q) => q.eq('clientId', user._id))
      .order('desc')
      .first()
    if (!saved) return null
    const { name: coachName, isAuthorGone } = await authorOf(ctx, saved.coachId)
    return { id: saved._id, coachName, isAuthorGone, at: saved._creationTime, changes: saved.changes }
  },
})
