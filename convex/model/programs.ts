import { ConvexError, v, type Infer } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { MutationCtx, QueryCtx } from '../_generated/server'
import { activeCoaching } from './coachings'
import { DEFAULT_CYCLE, MAX_STEPS, mesocycleOf, stepsOf, type Cycle } from './cycles'
import { addChange } from './planChanges'
import { currentStep, finishedSteps } from './steps'
import { lineOfTraining } from './enduranceResults'
import { checkDate } from './dates'
import { discardUnsaved, keptExercises, keptTrainings, loseUnsaved, planned } from './unsaved'
import {
  ENDURANCE,
  inOrder,
  MAX_PLAN_TRAININGS,
  MAX_TRAININGS,
  nextColor,
  placeOfEndurance,
  requireClientTraining,
  requirePrepared,
  requireTrainingClient,
  UNSAVED,
} from './trainings'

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

/** Every training of a plan, each step's in the plan's order. */
export async function trainingsOf(ctx: QueryCtx, programId: Id<'programs'>): Promise<Doc<'trainings'>[]> {
  const trainings = await ctx.db
    .query('trainings')
    .withIndex('by_programId_and_endedAt_and_microcycle', (q) => q.eq('programId', programId).eq('endedAt', undefined))
    .take(MAX_PLAN_TRAININGS)
  return inOrder(trainings, (await ctx.db.get('programs', programId))?.trainingOrder)
}

/** The trainings of one step, in the plan's order. In a simple cycle they are the same in each. */
export async function trainingsInStep(
  ctx: QueryCtx,
  { _id, cycle, trainingOrder }: Pick<Doc<'programs'>, '_id' | 'cycle' | 'trainingOrder'>,
  step: string,
): Promise<Doc<'trainings'>[]> {
  const trainings = await ctx.db
    .query('trainings')
    .withIndex('by_programId_and_endedAt_and_microcycle', (q) =>
      q.eq('programId', _id).eq('endedAt', undefined).eq('microcycle', microcycleAt(cycle, step)),
    )
    .take(MAX_TRAININGS)
  return inOrder(trainings, trainingOrder)
}

/** What the trainings of a step have as their `microcycle`. */
export const microcycleAt = (cycle: Cycle, step: string) => (cycle.kind === 'periodized' ? step : undefined)

/** How many trainings each step of a cycle has, given all of its plan's. */
export function countTrainings(cycle: Cycle, trainings: Pick<Doc<'trainings'>, 'microcycle'>[]): Map<string, number> {
  const counts = new Map<string | undefined, number>()
  for (const { microcycle } of trainings) counts.set(microcycle, (counts.get(microcycle) ?? 0) + 1)
  return new Map(stepsOf(cycle).map((step) => [step, counts.get(microcycleAt(cycle, step)) ?? 0]))
}

/** Every training a client has now, each step's in the plan's order. */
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

/** The plan a client follows now, with its finished steps and trainings, to read once for all that need it. */
export async function followedPlan(ctx: QueryCtx, clientId: Id<'users'>) {
  const program = await activeProgram(ctx, clientId)
  return {
    program,
    finished: program ? await finishedSteps(ctx, program._id) : [],
    trainings: await trainingsIn(ctx, clientId, program),
  }
}
export type FollowedPlan = Awaited<ReturnType<typeof followedPlan>>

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

/** The plan a client follows now, with its row made when only trainings are there; null without any plan. */
export async function currentProgram(ctx: MutationCtx, clientId: Id<'users'>): Promise<Doc<'programs'> | null> {
  const hasTrainings = (await trainingsIn(ctx, clientId, null)).length > 0
  return hasTrainings ? await ensureProgram(ctx, clientId) : await activeProgram(ctx, clientId)
}

/** Which plan a coach is changing: the one a client follows, or one that is being prepared. */
export const vPlanOf = v.union(v.object({ clientId: v.id('users') }), v.object({ programId: v.id('programs') }))
export type PlanOf = Infer<typeof vPlanOf>

/** That plan as it will be, when the signed-in coach may change it. */
export async function requirePlan(ctx: MutationCtx, plan: PlanOf): Promise<Doc<'programs'>> {
  if ('programId' in plan) return await requirePrepared(ctx, plan.programId)
  await requireTrainingClient(ctx, plan.clientId, 'changePlan')
  return planned(await ensureProgram(ctx, plan.clientId))
}

/** The trainings a step of a plan will have. */
const keptInStep = async (ctx: QueryCtx, { _id, cycle }: Doc<'programs'>, step: string) =>
  (await keptTrainings(ctx, _id)).filter(({ microcycle }) => microcycle === microcycleAt(cycle, step))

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

/**
 * Finishes the current step once each of its trainings is completed or skipped. Call it after
 * anything that can make that true, taking a training out of the plan included.
 */
export async function finishStep(ctx: MutationCtx, clientId: Id<'users'>, program: Doc<'programs'>): Promise<void> {
  const step = currentStep(program.cycle, await finishedSteps(ctx, program._id))
  if (step === null) return
  const trainings = await trainingsInStep(ctx, program, step)
  const completions = await completionsIn(ctx, program._id, step)
  const isLeft = trainings.some(({ _id }) => !completions.some(({ trainingId }) => trainingId === _id))
  if (trainings.length === 0 || isLeft) return
  await ctx.db.insert('finishedSteps', {
    clientId,
    programId: program._id,
    step,
    finishedOn: completions.map(({ date }) => date).reduce((last, date) => (date > last ? date : last)),
    ...countDecisions(completions),
    isUnseen: true,
  })
  await startNextWhenOver(ctx, clientId, program)
}

/** What the client says about a training in the step they are at. The step goes on once all are decided. */
export async function decide(
  ctx: MutationCtx,
  { id, step, date, isSkipped }: { id: Id<'trainings'>; step: string; date: string; isSkipped: boolean },
): Promise<void> {
  const training = await requireClientTraining(ctx, id, 'complete')
  checkDate(date)
  const program = await ensureProgram(ctx, training.clientId)
  const decided = (await completionsIn(ctx, program._id, step)).find(({ trainingId }) => trainingId === id)
  // Pressed twice: the first one counts, also when it has finished the step.
  if (decided && (isSkipped || !decided.isSkipped)) return
  const isOfStep = training.microcycle === microcycleAt(program.cycle, step)
  if (!isOfStep || step !== currentStep(program.cycle, await finishedSteps(ctx, program._id))) {
    throw new ConvexError({ code: 'NOT_THIS_STEP' })
  }
  // A skipped training can still be done while the step lasts.
  if (decided) await ctx.db.patch('completions', decided._id, { isSkipped: false, date })
  else {
    const { clientId } = training
    await ctx.db.insert('completions', { clientId, trainingId: id, programId: program._id, step, isSkipped, date })
  }
  await finishStep(ctx, training.clientId, program)
}

/** After the last step, starts the plan the coach has left for then. Without one, nothing repeats by itself. */
export async function startNextWhenOver(ctx: MutationCtx, clientId: Id<'users'>, program: Doc<'programs'>): Promise<void> {
  const finished = await finishedSteps(ctx, program._id)
  if (currentStep(program.cycle, finished) !== null) return
  await loseUnsaved(ctx, clientId, program._id)
  const next = await programFor(ctx, clientId, 'next')
  // A coach the client has since left has no say in what they do.
  if (!next || next.coachId !== (await activeCoaching(ctx, clientId))?.coachId) return
  // It may have been emptied since it was confirmed. The coach can fill it and confirm it again.
  if ((await trainingsOf(ctx, next._id)).length === 0) return
  const lastDay = finished.map(({ finishedOn }) => finishedOn).reduce((last, day) => (day > last ? day : last))
  await activate(ctx, clientId, next, lastDay)
}

/** What is added to a plan that a client follows waits until it is saved. */
const waiting = ({ state }: Pick<Doc<'programs'>, 'state'>) => ({ endedAt: state === 'active' ? (UNSAVED as typeof UNSAVED) : undefined })

/** Puts a new training in a step of a plan. An endurance training is white, whatever the others are. */
export async function insertTraining(
  ctx: MutationCtx,
  program: Doc<'programs'>,
  step: string,
  fields: Pick<Doc<'trainings'>, 'name' | 'kind' | 'parts' | 'lineId'>,
): Promise<Id<'trainings'>> {
  if (program.cycle.kind === 'periodized') await checkOpenStep(ctx, program, step)
  const trainings = await keptInStep(ctx, program, step)
  if (trainings.length >= MAX_TRAININGS) throw new ConvexError({ code: 'TOO_MANY_TRAININGS' })
  await checkRoom(ctx, program, 1)
  return await ctx.db.insert('trainings', {
    // On an active plan only; see the schema.
    clientId: program.state === 'active' ? program.clientId : undefined,
    programId: program._id,
    color: fields.kind === 'endurance' ? 'a' : nextColor(trainings),
    microcycle: microcycleAt(program.cycle, step),
    ...waiting(program),
    ...fields,
  })
}

/** Makes a prepared plan the one the client follows, in place of the one they have. */
export async function activate(
  ctx: MutationCtx,
  clientId: Id<'users'>,
  program: Doc<'programs'>,
  startedOn: string,
): Promise<void> {
  const old = await currentProgram(ctx, clientId)
  if (old?.unsaved) await discardUnsaved(ctx, old._id)
  if (old) await ctx.db.patch('programs', old._id, { state: 'ended', endedAt: Date.now() })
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
    .withIndex('by_programId_and_endedAt_and_microcycle', (q) => q.eq('programId', programId))) {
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
 * client the exercises and the endurance go on from the old ones, so that their graphs and "last time"
 * don't start again. A coach's own exercises that `coachId` can't use are left out. What waits to be saved
 * is copied as it will be, which is what the coach sees.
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
  const lines = noLines()
  for (const training of await keptTrainings(ctx, from)) {
    await copyTraining(ctx, training, { programId: to }, { coachId, isSameClient, lines })
  }
}

/** For someone else's copies, the first one of each exercise and of each training with endurance. */
const noLines = () => ({
  exercises: new Map<Id<'exercises'>, Id<'exercises'>>(),
  trainings: new Map<Id<'trainings'>, Id<'trainings'>>(),
})

/** Copies one training with its exercises and its endurance, and remembers the first copies in `lines`. */
async function copyTraining(
  ctx: MutationCtx,
  { _id, _creationTime, lineId, unsaved: _unsaved, endedAt: _endedAt, ...training }: Doc<'trainings'>,
  into: Partial<Doc<'trainings'>>,
  { coachId, isSameClient, lines }: {
    coachId: Id<'users'>
    isSameClient: boolean
    lines: ReturnType<typeof noLines>
  },
): Promise<void> {
  // Whose it is comes from `into` alone.
  // The copies are added in the training's order, which makes it theirs, but for the endurance's place.
  const ownLine = lineOfTraining({ _id, lineId })
  const trainingId = await ctx.db.insert('trainings', {
    ...training,
    clientId: undefined,
    exerciseOrder: undefined,
    ...(training.parts && { lineId: isSameClient ? ownLine : lines.trainings.get(ownLine) }),
    ...into,
  })
  if (!lines.trainings.has(ownLine)) lines.trainings.set(ownLine, trainingId)
  const exercises = await keptExercises(ctx, _id)
  const place = training.parts && placeOfEndurance(exercises, training.exerciseOrder)
  const beforeEndurance: Id<'exercises'>[] = []
  for (const [index, { _id: id, _creationTime, unsaved: _unsaved, endedAt: _endedAt, ...exercise }] of exercises.entries()) {
    if ('ownId' in exercise) {
      const own = await ctx.db.get('ownExercises', exercise.ownId)
      if (own?.coachId !== coachId || own.endedAt !== undefined) continue
    }
    const line = exercise.lineId ?? id
    const copy = await ctx.db.insert('exercises', {
      ...exercise,
      trainingId,
      endedAt: into.endedAt,
      lineId: isSameClient ? line : lines.exercises.get(line),
    })
    // For someone else, the first copy begins a line of its own.
    if (!lines.exercises.has(line)) lines.exercises.set(line, copy)
    if (place !== undefined && index < place) beforeEndurance.push(copy)
  }
  if (place !== undefined) await ctx.db.patch('trainings', trainingId, { exerciseOrder: [...beforeEndurance, ENDURANCE] })
}

/** Fills an empty step of a periodized plan with copies of the trainings of the one before it. */
export async function copyPreviousStep(
  ctx: MutationCtx,
  program: Doc<'programs'>,
  step: string,
  coachId: Id<'users'>,
): Promise<void> {
  const steps = stepsOf(program.cycle)
  const previous = steps[steps.indexOf(step) - 1]
  if (program.cycle.kind !== 'periodized' || previous === undefined) throw new ConvexError({ code: 'NO_PREVIOUS_STEP' })
  await checkOpenStep(ctx, program, step)
  if ((await keptInStep(ctx, program, step)).length > 0) throw new ConvexError({ code: 'STEP_NOT_EMPTY' })
  const trainings = await keptInStep(ctx, program, previous)
  await checkRoom(ctx, program, trainings.length)
  const clientId = program.state === 'active' ? program.clientId : undefined
  for (const training of trainings) {
    // The same person does both, so the graphs go on.
    await copyTraining(ctx, training, { clientId, microcycle: step, ...waiting(program) }, { coachId, isSameClient: true, lines: noLines() })
  }
}

/** Throws unless the plan has this step and the client hasn't finished it: what is done is history. */
export async function checkOpenStep(ctx: QueryCtx, program: Doc<'programs'>, step: string): Promise<void> {
  const isFinished = (await finishedSteps(ctx, program._id)).some((finished) => finished.step === step)
  if (isFinished || !stepsOf(program.cycle).includes(step)) throw new ConvexError({ code: 'NOT_THIS_STEP' })
}

/** Throws when this many more trainings are too many for the whole plan. */
export async function checkRoom(ctx: QueryCtx, program: Doc<'programs'>, more: number): Promise<void> {
  if ((await keptTrainings(ctx, program._id)).length + more > MAX_PLAN_TRAININGS) {
    throw new ConvexError({ code: 'TOO_MANY_TRAININGS' })
  }
}

/**
 * Fits the trainings of a plan being prepared to a changed cycle; `planCycle` does it for one a client follows. Those of a microcycle that is gone leave the plan. With
 * another kind of cycle, the first step that has any trainings keeps its own.
 */
export async function fitTrainings(ctx: MutationCtx, program: Doc<'programs'>, cycle: Cycle): Promise<void> {
  const trainings = await trainingsOf(ctx, program._id)
  const steps = stepsOf(cycle)
  const isSameKind = program.cycle.kind === cycle.kind
  const counts = countTrainings(program.cycle, trainings)
  const first = stepsOf(program.cycle).find((step) => counts.get(step))
  const kept = first === undefined ? undefined : microcycleAt(program.cycle, first)
  for (const { _id, microcycle } of trainings) {
    if (isSameKind) {
      if (microcycle !== undefined && !steps.includes(microcycle)) await ctx.db.patch('trainings', _id, { endedAt: Date.now() })
    } else if (microcycle === kept) await ctx.db.patch('trainings', _id, { microcycle: microcycleAt(cycle, steps[0]!) })
    else await ctx.db.patch('trainings', _id, { endedAt: Date.now() })
  }
}

const countDecisions = (completions: Doc<'completions'>[]) => {
  const skipped = completions.filter(({ isSkipped }) => isSkipped).length
  return { completed: completions.length - skipped, skipped }
}

/** How far a client is in their plan, for a glance. */
export async function progressOf(ctx: QueryCtx, clientId: Id<'users'>, { program, finished, trainings }: FollowedPlan) {
  const cycle = program?.cycle ?? DEFAULT_CYCLE
  const steps = stepsOf(cycle)
  const current = currentStep(cycle, finished)
  const decided = program && current !== null ? await completionsIn(ctx, program._id, current) : []
  // A training taken out of the plan is no longer among those counted in this step.
  const now = decided.filter(({ trainingId }) => trainings.some(({ _id }) => _id === trainingId))
  const inStep = countTrainings(cycle, trainings)
  const isFinished = new Set(finished.map(({ step }) => step))
  const left = steps.filter((step) => !isFinished.has(step)).reduce((sum, step) => sum + inStep.get(step)!, 0)
  const counts = [...finished, countDecisions(now)]
  const sum = (key: 'completed' | 'skipped') => counts.reduce((total, count) => total + count[key], 0)
  return {
    hasPlan: trainings.length > 0,
    /** Whether the coach has changes to save in it. */
    isUnsaved: program?.unsaved !== undefined,
    /** From 1; null after the last step. */
    step: current === null ? null : steps.indexOf(current) + 1,
    steps: steps.length,
    /** Whether the client waits for the coach to fill the step they are at. */
    isStepEmpty: trainings.length > 0 && current !== null && inStep.get(current) === 0,
    isPeriodized: cycle.kind === 'periodized',
    mesocycle: (current !== null && mesocycleOf(cycle, current)?.name) || null,
    completed: sum('completed'),
    skipped: sum('skipped'),
    /** What the finished steps had, and what the plan has now for the others. */
    all: finished.reduce((total, { completed, skipped }) => total + completed + skipped, 0) + left,
    /** Steps the coach hasn't reviewed. */
    toReview: (await unreviewedSteps(ctx, clientId)).length,
  }
}

/**
 * Throws when a changed cycle moves or drops a step that is finished or begun, puts a new one before
 * it, or is of another kind once there is such a step.
 */
export async function checkNewCycle(ctx: QueryCtx, program: Doc<'programs'>, cycle: Cycle): Promise<void> {
  const steps = stepsOf(cycle)
  const finished = await finishedSteps(ctx, program._id)
  const current = currentStep(program.cycle, finished)
  const begun = finished.map(({ step }) => step)
  if (current !== null && (await completionsIn(ctx, program._id, current)).length > 0) begun.push(current)
  const isKept = steps.slice(0, begun.length).every((step) => begun.includes(step)) && steps.length >= begun.length
  if (!isKept || (begun.length > 0 && cycle.kind !== program.cycle.kind)) throw new ConvexError({ code: 'STEP_BEGUN' })
}
