import { v, type Infer } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { MutationCtx, QueryCtx } from '../_generated/server'
import { currentStep, finishedSteps } from './steps'

/** One thing a coach did to a client's plan. `name` is what it was called then; a cycle has none. */
export const vPlanChange = v.object({
  kind: v.union(v.literal('added'), v.literal('changed'), v.literal('removed')),
  what: v.union(v.literal('training'), v.literal('exercise'), v.literal('cycle'), v.literal('plan'), v.literal('nextPlan')),
  name: v.string(),
})
export type PlanChange = Infer<typeof vPlanChange>

/** More than one review needs to tell. */
const MAX_CHANGES = 50

/** What was changed since the last review, oldest first. */
export async function untoldChanges(ctx: QueryCtx, clientId: Id<'users'>): Promise<Doc<'planChanges'>[]> {
  return await ctx.db
    .query('planChanges')
    .withIndex('by_clientId_and_reviewId', (q) => q.eq('clientId', clientId).eq('reviewId', undefined))
    .take(MAX_CHANGES)
}

export const showChange = ({ kind, what, name }: Doc<'planChanges'>): PlanChange => ({ kind, what, name })

/**
 * Remembers a change to the plan a client follows, for the next review. Not before they have begun
 * it: until then the coach is still writing it. The same goes for the later weeks of a periodized plan.
 */
export async function noteChange(
  ctx: MutationCtx,
  { programId, clientId, microcycle }: Pick<Doc<'trainings'>, 'programId' | 'clientId' | 'microcycle'>,
  change: PlanChange & { subject: string },
): Promise<void> {
  if (!clientId || !programId) return
  const begun = await ctx.db
    .query('completions')
    .withIndex('by_programId_and_step', (q) => q.eq('programId', programId))
    .first()
  if (!begun) return
  if (microcycle !== undefined) {
    const program = await ctx.db.get('programs', programId)
    if (program && currentStep(program.cycle, await finishedSteps(ctx, programId)) !== microcycle) return
  }
  await addChange(ctx, clientId, change)
}

/** The same for a training. */
export async function noteTraining(ctx: MutationCtx, id: Id<'trainings'>, kind: PlanChange['kind']): Promise<void> {
  const training = await ctx.db.get('trainings', id)
  if (training) await noteChange(ctx, training, { kind, what: 'training', name: training.name, subject: id })
}

export async function addChange(
  ctx: MutationCtx,
  clientId: Id<'users'>,
  change: PlanChange & { subject: string },
): Promise<void> {
  const untold = await untoldChanges(ctx, clientId)
  const earlier = untold.find(({ subject }) => subject === change.subject)
  if (!earlier) {
    if (untold.length < MAX_CHANGES) await ctx.db.insert('planChanges', { clientId, ...change })
  } else if (earlier.kind === 'added' && change.kind === 'removed') {
    // The client never saw it.
    await ctx.db.delete('planChanges', earlier._id)
  } else {
    const kind = earlier.kind === 'added' ? 'added' : change.kind
    await ctx.db.patch('planChanges', earlier._id, { kind, what: change.what, name: change.name })
  }
}

/** Forgets a change that came to nothing before the client was told. */
export async function forgetChange(ctx: MutationCtx, clientId: Id<'users'>, subject: string): Promise<void> {
  const change = (await untoldChanges(ctx, clientId)).find((each) => each.subject === subject)
  if (change) await ctx.db.delete('planChanges', change._id)
}
