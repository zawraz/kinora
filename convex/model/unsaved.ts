import { compareValues, v, type Infer, type Value } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { MutationCtx, QueryCtx } from '../_generated/server'
import { activeCoaching } from './coachings'
import { stepsOf, vCycle, type Cycle } from './cycles'
import { vPart } from './endurance'
import { whatIs } from './ownExercises'
import { MAX_SAVED_CHANGES, type PlanChange } from './planChanges'
import {
  inOrder,
  MAX_EXERCISES,
  MAX_PLAN_TRAININGS,
  orderWith,
  placeOfEndurance,
  UNSAVED,
  vExerciseOrder,
  vPlanFields,
  type ExerciseOrder,
  type PlanFields,
} from './trainings'

/*
 * What a coach has changed in the plan a client follows, and not saved yet. It waits on the plan's own
 * rows, so that everything keeps its id and what the client does meanwhile stays with it:
 * - what is new has `UNSAVED` as its `endedAt`, and so is in no plan for anyone who doesn't ask for it;
 * - what is changed or removed is as before, with what it will be in `unsaved`.
 * The program's own `unsaved` is there as long as anything waits. Only the coach's side reads any of it.
 * A plan being prepared is changed directly: nobody follows it.
 */

/** What a training of the plan will be; whatever is missing stays. */
export const vUnsavedTraining = v.object({
  isRemoved: v.optional(v.literal(true)),
  /** The changed cycle has no place for it. It comes back when the cycle does. */
  isOutOfCycle: v.optional(v.literal(true)),
  name: v.optional(v.string()),
  /** Null takes the endurance out. */
  parts: v.optional(v.union(v.array(vPart), v.null())),
  /** Null for none, as in a simple cycle. */
  microcycle: v.optional(v.union(v.string(), v.null())),
  exerciseOrder: v.optional(vExerciseOrder),
  /** Whether something waits on its exercises, so that those of the others needn't be read. */
  hasExercises: v.optional(v.literal(true)),
})
type UnsavedTraining = Infer<typeof vUnsavedTraining>

export const vUnsavedExercise = v.union(
  v.object({ kind: v.literal('removed') }),
  v.object({ kind: v.literal('changed'), fields: vPlanFields }),
)

export const vUnsavedProgram = v.object({
  /** When the coach last changed anything, in milliseconds. */
  at: v.number(),
  cycle: v.optional(vCycle),
  trainingOrder: v.optional(v.array(v.id('trainings'))),
})

/** What will happen to a training or an exercise once the plan is saved. */
export const vMark = v.union(v.literal('added'), v.literal('changed'), v.literal('removed'))
export type Mark = Infer<typeof vMark>

export const isSame = (a: unknown, b: unknown) => compareValues(a as Value | undefined, b as Value | undefined) === 0

/** The plan with the cycle and the order of trainings it will have. */
export const planned = (program: Doc<'programs'>): Doc<'programs'> => ({
  ...program,
  cycle: program.unsaved?.cycle ?? program.cycle,
  trainingOrder: program.unsaved?.trainingOrder ?? program.trainingOrder,
})

export function markOfTraining({ endedAt, unsaved }: Doc<'trainings'>): Mark | undefined {
  if (endedAt === UNSAVED) return 'added'
  if (unsaved?.isRemoved) return 'removed'
  const isChanged = unsaved && (unsaved.name !== undefined || unsaved.parts !== undefined || unsaved.exerciseOrder)
  return isChanged ? 'changed' : undefined
}

export const markOfExercise = ({ endedAt, unsaved }: Doc<'exercises'>): Mark | undefined =>
  endedAt === UNSAVED ? 'added' : unsaved?.kind

/** A training as it will be. Its marks can still be told from it. */
export function plannedTraining(training: Doc<'trainings'>): Doc<'trainings'> {
  const { unsaved } = training
  if (!unsaved) return training
  const { name, parts, microcycle, exerciseOrder } = unsaved
  return {
    ...training,
    name: name ?? training.name,
    parts: parts === undefined ? training.parts : (parts ?? undefined),
    microcycle: microcycle === undefined ? training.microcycle : (microcycle ?? undefined),
    exerciseOrder: exerciseOrder ?? training.exerciseOrder,
  }
}

/** The rows of a plan as they are stored: what the client has, then what is new. */
async function rowsOf(ctx: QueryCtx, programId: Id<'programs'>): Promise<Doc<'trainings'>[]> {
  const rows = await Promise.all(
    ([undefined, UNSAVED] as const).map((endedAt) =>
      ctx.db
        .query('trainings')
        .withIndex('by_programId_and_endedAt_and_microcycle', (q) => q.eq('programId', programId).eq('endedAt', endedAt))
        .take(MAX_PLAN_TRAININGS),
    ),
  )
  return rows.flat()
}

/** Every training of a plan as it will be, in its order. One that will be removed is still among them, and marked. */
export async function plannedTrainings(ctx: QueryCtx, programId: Id<'programs'>): Promise<Doc<'trainings'>[]> {
  const program = await ctx.db.get('programs', programId)
  const rows = (await rowsOf(ctx, programId)).filter(({ unsaved }) => !unsaved?.isOutOfCycle).map(plannedTraining)
  return inOrder(rows, program ? planned(program).trainingOrder : undefined)
}

/** The same without those that will be removed. */
export async function keptTrainings(ctx: QueryCtx, programId: Id<'programs'>): Promise<Doc<'trainings'>[]> {
  return (await plannedTrainings(ctx, programId)).filter(({ unsaved }) => !unsaved?.isRemoved)
}

/** Also without what the fields leave out, which would otherwise stay as it was. */
const whole = (fields: PlanFields): PlanFields => ({ rir: undefined, load: undefined, level: undefined, rest: undefined, ...fields })

/** A training's exercises as they will be, in their order. One that will be removed is still among them, and marked. */
export async function plannedExercises(ctx: QueryCtx, trainingId: Id<'trainings'>): Promise<Doc<'exercises'>[]> {
  const training = await ctx.db.get('trainings', trainingId)
  const exercises = (await exerciseRows(ctx, trainingId)).map((exercise) =>
    exercise.unsaved?.kind === 'changed' ? { ...exercise, ...whole(exercise.unsaved.fields) } : exercise,
  )
  return inOrder(exercises, training ? plannedTraining(training).exerciseOrder : undefined)
}

/** The same without those that will be removed. */
export async function keptExercises(ctx: QueryCtx, trainingId: Id<'trainings'>): Promise<Doc<'exercises'>[]> {
  return (await plannedExercises(ctx, trainingId)).filter(({ unsaved }) => unsaved?.kind !== 'removed')
}

async function exerciseRows(ctx: QueryCtx, trainingId: Id<'trainings'>): Promise<Doc<'exercises'>[]> {
  const rows = await Promise.all(
    ([undefined, UNSAVED] as const).map((endedAt) =>
      ctx.db
        .query('exercises')
        .withIndex('by_trainingId_and_endedAt', (q) => q.eq('trainingId', trainingId).eq('endedAt', endedAt))
        .take(MAX_EXERCISES),
    ),
  )
  return rows.flat()
}

/** What waits to be saved, in the plan's order, then that order and the cycle. What a new or removed training has isn't told apart. */
export async function unsavedChanges(ctx: QueryCtx, program: Doc<'programs'>, coachId: Id<'users'>): Promise<PlanChange[]> {
  if (!program.unsaved) return []
  const changes = await Promise.all(
    (await plannedTrainings(ctx, program._id)).map(async (training): Promise<PlanChange[]> => {
      const kind = markOfTraining(training)
      const own: PlanChange[] = kind ? [{ kind, what: 'training', name: training.name }] : []
      if (kind === 'added' || kind === 'removed' || !training.unsaved?.hasExercises) return own
      const inside = await Promise.all(
        (await plannedExercises(ctx, training._id)).map(async (exercise): Promise<PlanChange[]> => {
          const kind = markOfExercise(exercise)
          return kind ? [{ kind, what: 'exercise', name: (await whatIs(ctx, exercise, coachId)).name }] : []
        }),
      )
      return [...own, ...inside.flat()]
    }),
  )
  const { cycle } = program.unsaved
  const isMoved = await hasMoved(ctx, program)
  return [...changes.flat(), ...(isMoved ? [{ kind: 'changed' as const, what: 'order' as const, name: '' }] : []), ...(cycle ? [{ kind: 'changed' as const, what: 'cycle' as const, name: '' }] : [])]
}

/** Whether trainings the client has will change places. Where a new one comes is told with it. */
async function hasMoved(ctx: QueryCtx, program: Doc<'programs'>): Promise<boolean> {
  if (!program.unsaved?.trainingOrder) return false
  const kept = (await keptTrainings(ctx, program._id)).filter(({ endedAt }) => endedAt !== UNSAVED)
  // As the client has them; `kept` is in the new order, which would decide between those without a place.
  const before = inOrder(kept.toSorted((a, b) => a._creationTime - b._creationTime), program.trainingOrder)
  const places = (rows: Doc<'trainings'>[], step: string | undefined) => rows.filter(({ microcycle }) => microcycle === step).map(({ _id }) => _id)
  return [...new Set(kept.map(({ microcycle }) => microcycle))].some((step) => !isSame(places(kept, step), places(before, step)))
}

/**
 * Puts the trainings of one step in a new order, still unsaved on a plan that a client follows. The
 * others stay where they are.
 */
export async function moveTrainings(ctx: MutationCtx, program: Doc<'programs'>, order: Id<'trainings'>[]): Promise<void> {
  const next = [...order]
  const trainingOrder = (await plannedTrainings(ctx, program._id)).map(({ _id }) => (order.includes(_id) ? next.shift()! : _id))
  if (program.state !== 'active') await ctx.db.patch('programs', program._id, { trainingOrder })
  else await ctx.db.patch('programs', program._id, { unsaved: { ...program.unsaved, at: Date.now(), trainingOrder } })
}

/** Notes that something was changed now. Once nothing differs any more, nothing waits. */
export async function touch(ctx: MutationCtx, programId: Id<'programs'>, coachId: Id<'users'>): Promise<void> {
  const program = (await ctx.db.get('programs', programId))!
  const unsaved = { ...program.unsaved, at: Date.now() }
  await ctx.db.patch('programs', programId, { unsaved })
  if ((await unsavedChanges(ctx, { ...program, unsaved }, coachId)).length === 0) await discardUnsaved(ctx, programId)
}

/** Changes what a training of an active plan will be; `undefined` leaves that as the client has it. */
export async function planTraining(
  ctx: MutationCtx,
  id: Id<'trainings'>,
  change: Partial<UnsavedTraining>,
): Promise<void> {
  const training = await ctx.db.get('trainings', id)
  const next = Object.fromEntries(Object.entries({ ...training?.unsaved, ...change }).filter(([, value]) => value !== undefined))
  await ctx.db.patch('trainings', id, { unsaved: Object.keys(next).length > 0 ? next : undefined })
}

/** Gives a training of an active plan the coach's own order, or none when it is the one the client has, with what is new last. */
export async function planOrder(ctx: MutationCtx, training: Doc<'trainings'>, order: ExerciseOrder): Promise<void> {
  const rows = await exerciseRows(ctx, training._id)
  const whole = (order: ExerciseOrder | undefined) => {
    const exercises = inOrder(rows, order)
    return orderWith(exercises.map(({ _id }) => _id), placeOfEndurance(exercises, order))
  }
  const usual = whole(training.exerciseOrder)
  const next = whole(order)
  await planTraining(ctx, training._id, { exerciseOrder: isSame(next, usual) ? undefined : next })
}

/** Deletes a training that was never saved, with its exercises: nobody has done anything in it. */
export async function deleteAdded(ctx: MutationCtx, trainingId: Id<'trainings'>): Promise<void> {
  for (const { _id } of await exerciseRows(ctx, trainingId)) await ctx.db.delete('exercises', _id)
  await ctx.db.delete('trainings', trainingId)
}

/** The first step of a cycle that has any of these trainings, as their `microcycle`. */
function firstOf(cycle: Cycle, trainings: Pick<Doc<'trainings'>, 'microcycle'>[]): string | undefined {
  return cycle.kind === 'simple'
    ? undefined
    : stepsOf(cycle).find((step) => trainings.some(({ microcycle }) => microcycle === step))
}

/**
 * Gives the plan another cycle, still unsaved, and fits its trainings to it as `fitTrainings` does. What
 * the client has is fitted from the cycle they have, so that going back to that one takes nothing away.
 */
export async function planCycle(ctx: MutationCtx, program: Doc<'programs'>, cycle: Cycle): Promise<void> {
  const rows = await rowsOf(ctx, program._id)
  const before = planned(program).cycle
  const steps = stepsOf(cycle)
  const first = {
    saved: firstOf(program.cycle, rows.filter(({ endedAt, unsaved }) => endedAt === undefined && !unsaved?.isRemoved)),
    planned: firstOf(before, rows.filter(({ unsaved }) => !unsaved?.isRemoved && !unsaved?.isOutOfCycle).map(plannedTraining)),
  }
  /** Where a training goes, or null when there is no place for it. */
  const place = (microcycle: string | undefined, from: Cycle, kept: string | undefined) => {
    if (from.kind === cycle.kind) return microcycle === undefined || steps.includes(microcycle) ? { microcycle } : null
    return microcycle === kept ? { microcycle: cycle.kind === 'periodized' ? steps[0] : undefined } : null
  }
  for (const training of rows) {
    const { _id, microcycle, endedAt } = training
    if (endedAt === UNSAVED) {
      const to = place(microcycle, before, first.planned)
      if (to) await ctx.db.patch('trainings', _id, to)
      else await deleteAdded(ctx, _id)
      continue
    }
    const to = place(microcycle, program.cycle, first.saved)
    await planTraining(ctx, _id, {
      isOutOfCycle: to ? undefined : true,
      microcycle: !to || to.microcycle === microcycle ? undefined : (to.microcycle ?? null),
    })
  }
  const isBack = isSame(cycle, program.cycle)
  const trainingOrder = program.unsaved?.trainingOrder
  await ctx.db.patch('programs', program._id, {
    unsaved: { at: Date.now(), ...(trainingOrder && { trainingOrder }), ...(!isBack && { cycle }) },
  })
}

/** Makes the plan what it was planned to be, all at once. */
export async function applyUnsaved(ctx: MutationCtx, program: Doc<'programs'>): Promise<void> {
  const endedAt = Date.now()
  for (const training of await rowsOf(ctx, program._id)) {
    const { _id, unsaved } = training
    const isAdded = training.endedAt === UNSAVED
    if (!isAdded && !unsaved) continue
    if (isAdded || unsaved?.hasExercises) {
      for (const exercise of await exerciseRows(ctx, _id)) {
        if (exercise.endedAt === UNSAVED) await ctx.db.patch('exercises', exercise._id, { endedAt: undefined })
        else if (exercise.unsaved?.kind === 'removed') await ctx.db.patch('exercises', exercise._id, { endedAt, unsaved: undefined })
        else if (exercise.unsaved) await ctx.db.patch('exercises', exercise._id, { ...whole(exercise.unsaved.fields), unsaved: undefined })
      }
    }
    const { name, parts, microcycle, exerciseOrder } = plannedTraining(training)
    const isGone = unsaved?.isRemoved || unsaved?.isOutOfCycle
    await ctx.db.patch(
      'trainings',
      _id,
      isGone ? { endedAt, unsaved: undefined } : { name, parts, microcycle, exerciseOrder, endedAt: undefined, unsaved: undefined },
    )
  }
  const { cycle, trainingOrder } = planned(program)
  await ctx.db.patch('programs', program._id, { cycle, trainingOrder, unsaved: undefined })
}

/** Forgets everything that waits: the plan stays as the client has it. */
export async function discardUnsaved(ctx: MutationCtx, programId: Id<'programs'>): Promise<void> {
  for (const { _id, endedAt, unsaved } of await rowsOf(ctx, programId)) {
    if (endedAt === UNSAVED) {
      await deleteAdded(ctx, _id)
      continue
    }
    if (!unsaved) continue
    if (unsaved.hasExercises) {
      for (const exercise of await exerciseRows(ctx, _id)) {
        if (exercise.endedAt === UNSAVED) await ctx.db.delete('exercises', exercise._id)
        else if (exercise.unsaved) await ctx.db.patch('exercises', exercise._id, { unsaved: undefined })
      }
    }
    await ctx.db.patch('trainings', _id, { unsaved: undefined })
  }
  await ctx.db.patch('programs', programId, { unsaved: undefined })
}

/** The client has finished the plan before its changes were saved: they go with it, and the coach is told. */
export async function loseUnsaved(ctx: MutationCtx, clientId: Id<'users'>, programId: Id<'programs'>): Promise<void> {
  const program = await ctx.db.get('programs', programId)
  if (!program?.unsaved) return
  await discardUnsaved(ctx, programId)
  const coaching = await activeCoaching(ctx, clientId)
  if (coaching) await ctx.db.patch('coachings', coaching._id, { lostChangesAt: Date.now() })
}

/** Tells the client what was saved. */
export async function tellSaved(
  ctx: MutationCtx,
  { clientId, coachId, changes }: { clientId: Id<'users'>; coachId: Id<'users'>; changes: PlanChange[] },
): Promise<void> {
  await ctx.db.insert('savedPlans', { clientId, coachId, changes: changes.slice(0, MAX_SAVED_CHANGES) })
}
