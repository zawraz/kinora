import { ConvexError, v, type Infer } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { MutationCtx, QueryCtx } from '../_generated/server'
import { activeCoaching } from './coachings'
import { DEFAULT_CYCLE, MAX_STEPS, stepsOf, type Cycle } from './cycles'
import { addChange } from './planChanges'
import { activeExercises, MAX_TRAININGS, requirePrepared, requireTrainingClient } from './trainings'

// A client's plan is a `programs` row with its trainings. Plans from before programs have trainings
// only: they are read as a simple cycle repeated once, and get their row with the first change.

/** The plan a client follows now; null when there is no row for it, see above. */
export async function activeProgram(ctx: QueryCtx, clientId: Id<'users'>): Promise<Doc<'programs'> | null> {
  return await ctx.db
    .query('programs')
    .withIndex('by_clientId_and_state', (q) => q.eq('clientId', clientId).eq('state', 'active'))
    .unique()
}

/** The plan prepared for a client in one of these states; null when there is none. */
export async function programFor(
  ctx: QueryCtx,
  clientId: Id<'users'>,
  state: 'draft' | 'next',
): Promise<Doc<'programs'> | null> {
  return await ctx.db
    .query('programs')
    .withIndex('by_clientId_and_state', (q) => q.eq('clientId', clientId).eq('state', state))
    .unique()
}

/** The trainings of a plan, oldest first. */
export async function trainingsOf(ctx: QueryCtx, programId: Id<'programs'>): Promise<Doc<'trainings'>[]> {
  return await ctx.db
    .query('trainings')
    .withIndex('by_programId_and_endedAt', (q) => q.eq('programId', programId).eq('endedAt', undefined))
    .take(MAX_TRAININGS)
}

/** The trainings a client has now, oldest first. */
export async function trainingsIn(
  ctx: QueryCtx,
  clientId: Id<'users'>,
  program: Doc<'programs'> | null,
): Promise<Doc<'trainings'>[]> {
  if (program) return await trainingsOf(ctx, program._id)
  return await ctx.db
    .query('trainings')
    .withIndex('by_clientId_and_programId_and_endedAt', (q) =>
      q.eq('clientId', clientId).eq('programId', undefined).eq('endedAt', undefined),
    )
    .take(MAX_TRAININGS)
}

/** The client's plan, made now when it has no row yet. */
export async function ensureProgram(ctx: MutationCtx, clientId: Id<'users'>): Promise<Doc<'programs'>> {
  const program = await activeProgram(ctx, clientId)
  if (program) return program
  const trainings = await trainingsIn(ctx, clientId, null)
  const programId = await ctx.db.insert('programs', {
    clientId,
    coachId: (await activeCoaching(ctx, clientId))?.coachId,
    state: 'active',
    cycle: DEFAULT_CYCLE,
  })
  for (const { _id } of trainings) await ctx.db.patch('trainings', _id, { programId })
  return (await ctx.db.get('programs', programId))!
}

/** Which plan a coach is changing: the one a client follows, or one that is being prepared. */
export const vPlanOf = v.union(v.object({ clientId: v.id('users') }), v.object({ programId: v.id('programs') }))
export type PlanOf = Infer<typeof vPlanOf>

/** That plan, when the signed-in coach may change it. */
export async function requirePlan(ctx: MutationCtx, plan: PlanOf): Promise<Doc<'programs'>> {
  if ('programId' in plan) return await requirePrepared(ctx, plan.programId)
  await requireTrainingClient(ctx, plan.clientId, 'changePlan')
  return await ensureProgram(ctx, plan.clientId)
}

export async function finishedSteps(ctx: QueryCtx, programId: Id<'programs'>): Promise<Doc<'finishedSteps'>[]> {
  return await ctx.db
    .query('finishedSteps')
    .withIndex('by_programId', (q) => q.eq('programId', programId))
    .take(MAX_STEPS)
}

/** What a client has finished and their coach hasn't reviewed, oldest first, in earlier plans too. */
export async function unreviewedSteps(ctx: QueryCtx, clientId: Id<'users'>): Promise<Doc<'finishedSteps'>[]> {
  return await ctx.db
    .query('finishedSteps')
    .withIndex('by_clientId_and_reviewId', (q) => q.eq('clientId', clientId).eq('reviewId', undefined))
    .take(MAX_STEPS)
}

/** What the client completed or skipped in one step. */
export async function completionsIn(
  ctx: QueryCtx,
  programId: Id<'programs'>,
  step: string,
): Promise<Doc<'completions'>[]> {
  return await ctx.db
    .query('completions')
    .withIndex('by_programId_and_step', (q) => q.eq('programId', programId).eq('step', step))
    // Trainings taken out of the plan may have theirs too.
    .take(MAX_TRAININGS * 5)
}

/** The step the client is at: the first one not finished. Null after the last one. */
export function currentStep(cycle: Cycle, finished: Pick<Doc<'finishedSteps'>, 'step'>[]): string | null {
  const done = new Set(finished.map(({ step }) => step))
  return stepsOf(cycle).find((step) => !done.has(step)) ?? null
}

/**
 * Finishes the current step once each of its trainings is completed or skipped. Call it after
 * anything that can make that true, taking a training out of the plan included.
 */
export async function finishStep(ctx: MutationCtx, clientId: Id<'users'>, program: Doc<'programs'>): Promise<void> {
  const step = currentStep(program.cycle, await finishedSteps(ctx, program._id))
  if (step === null) return
  const trainings = await trainingsIn(ctx, clientId, program)
  const completions = await completionsIn(ctx, program._id, step)
  const isLeft = trainings.some(({ _id }) => !completions.some(({ trainingId }) => trainingId === _id))
  if (trainings.length === 0 || isLeft) return
  await ctx.db.insert('finishedSteps', {
    clientId,
    programId: program._id,
    step,
    finishedOn: completions.map(({ date }) => date).reduce((last, date) => (date > last ? date : last)),
    ...countDecisions(completions),
  })
  await startNextWhenOver(ctx, clientId, program)
}

/** After the last step, starts the plan the coach has left for then. Without one, nothing repeats by itself. */
export async function startNextWhenOver(ctx: MutationCtx, clientId: Id<'users'>, program: Doc<'programs'>): Promise<void> {
  const finished = await finishedSteps(ctx, program._id)
  if (currentStep(program.cycle, finished) !== null) return
  const next = await programFor(ctx, clientId, 'next')
  // A coach the client has since left has no say in what they do.
  if (!next || next.coachId !== (await activeCoaching(ctx, clientId))?.coachId) return
  const lastDay = finished.map(({ finishedOn }) => finishedOn).reduce((last, day) => (day > last ? day : last))
  await activate(ctx, clientId, next, lastDay)
}

/** Makes a prepared plan the one the client follows, in place of the one they have. */
export async function activate(
  ctx: MutationCtx,
  clientId: Id<'users'>,
  program: Doc<'programs'>,
  startedOn: string,
): Promise<void> {
  const hasTrainings = (await trainingsIn(ctx, clientId, null)).length > 0
  const old = hasTrainings ? await ensureProgram(ctx, clientId) : await activeProgram(ctx, clientId)
  if (old) await ctx.db.patch('programs', old._id, { state: 'ended' })
  for (const { _id } of await trainingsOf(ctx, program._id)) await ctx.db.patch('trainings', _id, { clientId })
  const { continues, name } = program
  const seriesStartedOn = old && continues === old._id ? (old.seriesStartedOn ?? old.startedOn ?? '') : startedOn
  await ctx.db.patch('programs', program._id, { state: 'active', startedOn, seriesStartedOn })
  // The client's very first plan is no news on top of the plan itself.
  if (old) await addChange(ctx, clientId, { kind: 'added', what: 'plan', name: name ?? '', subject: program._id })
}

/** Deletes a plan that never became a client's: there is nothing they did in it to keep. */
export async function deletePrepared(ctx: MutationCtx, programId: Id<'programs'>): Promise<void> {
  for await (const training of ctx.db
    .query('trainings')
    .withIndex('by_programId_and_endedAt', (q) => q.eq('programId', programId))) {
    for await (const exercise of ctx.db
      .query('exercises')
      .withIndex('by_trainingId_and_endedAt', (q) => q.eq('trainingId', training._id))) {
      await ctx.db.delete('exercises', exercise._id)
    }
    await ctx.db.delete('trainings', training._id)
  }
  await ctx.db.delete('programs', programId)
}

/**
 * Copies a plan's trainings and exercises into another one, without results or comments. For the same
 * client the exercises go on from the old ones, so that their graphs don't start again. A coach's own
 * exercises that `coachId` can't use are left out.
 */
export async function copyTrainings(
  ctx: MutationCtx,
  { from, to, coachId, isSameClient }: {
    from: Id<'programs'>
    to: Id<'programs'>
    coachId: Id<'users'>
    isSameClient: boolean
  },
): Promise<void> {
  const lines = new Map<Id<'exercises'>, Id<'exercises'>>()
  for (const { _id, _creationTime, clientId, programId, ...training } of await trainingsOf(ctx, from)) {
    const trainingId = await ctx.db.insert('trainings', { ...training, programId: to })
    for (const { _id: id, _creationTime, ...exercise } of await activeExercises(ctx, _id)) {
      if ('ownId' in exercise) {
        const own = await ctx.db.get('ownExercises', exercise.ownId)
        if (own?.coachId !== coachId || own.endedAt !== undefined) continue
      }
      const line = exercise.lineId ?? id
      const copy = await ctx.db.insert('exercises', {
        ...exercise,
        trainingId,
        lineId: isSameClient ? line : lines.get(line),
      })
      // For someone else, the first copy begins a line of its own.
      if (!lines.has(line)) lines.set(line, copy)
    }
  }
}

const countDecisions = (completions: Doc<'completions'>[]) => {
  const skipped = completions.filter(({ isSkipped }) => isSkipped).length
  return { completed: completions.length - skipped, skipped }
}

/** How far a client is in their plan, for a glance. */
export async function progressOf(ctx: QueryCtx, clientId: Id<'users'>) {
  const program = await activeProgram(ctx, clientId)
  const cycle = program?.cycle ?? DEFAULT_CYCLE
  const steps = stepsOf(cycle)
  const finished = program ? await finishedSteps(ctx, program._id) : []
  const current = currentStep(cycle, finished)
  const trainings = await trainingsIn(ctx, clientId, program)
  const decided = program && current !== null ? await completionsIn(ctx, program._id, current) : []
  // A training taken out of the plan is no longer among those counted in this step.
  const now = decided.filter(({ trainingId }) => trainings.some(({ _id }) => _id === trainingId))
  const counts = [...finished, countDecisions(now)]
  const sum = (key: 'completed' | 'skipped') => counts.reduce((total, count) => total + count[key], 0)
  return {
    hasPlan: trainings.length > 0,
    /** From 1; null after the last step. */
    step: current === null ? null : steps.indexOf(current) + 1,
    steps: steps.length,
    completed: sum('completed'),
    skipped: sum('skipped'),
    /** What the finished steps had, and what the plan has now for the others. */
    all: finished.reduce((total, { completed, skipped }) => total + completed + skipped, 0) + trainings.length * (steps.length - finished.length),
    /** Steps the coach hasn't reviewed. */
    toReview: (await unreviewedSteps(ctx, clientId)).length,
  }
}

/** Throws when a changed cycle has no place for a step that is finished or begun. */
export async function checkNewCycle(ctx: QueryCtx, program: Doc<'programs'>, cycle: Cycle): Promise<void> {
  const steps = new Set(stepsOf(cycle))
  const finished = await finishedSteps(ctx, program._id)
  const current = currentStep(program.cycle, finished)
  const begun = finished.map(({ step }) => step)
  if (current !== null && (await completionsIn(ctx, program._id, current)).length > 0) begun.push(current)
  if (!begun.every((step) => steps.has(step))) throw new ConvexError({ code: 'STEP_BEGUN' })
}
