import { v } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { hasComments } from './comments'
import { showEndurance, vShownEndurance } from './enduranceResults'
import { whatIs } from './ownExercises'
import { lineOf } from './recordings'
import { skippedIn } from './skips'
import { isInSpan, type StepSpan } from './steps'
import { markOfExercise, markOfTraining, plannedExercises, vMark } from './unsaved'
import { activeExercises, ENDURANCE, placeOfEndurance, vExerciseFields, vSet, vTrainingColor } from './trainings'

/** A step of a cycle, the day the client finished it, and how many trainings it has. */
export const vStep = v.object({
  key: v.string(),
  finishedOn: v.union(v.string(), v.null()),
  trainings: v.number(),
})

/** The newest results of an exercise that a screen shows: a year of weekly training. */
const MAX_RESULTS_SHOWN = 52

const vResult = v.object({ id: v.id('results'), date: v.string(), sets: v.array(vSet) })
const vExercise = vExerciseFields.extend({
  id: v.id('exercises'),
  /** Set for one of the coach's own exercises: how to do it is there, not in the library. */
  ownId: v.optional(v.id('ownExercises')),
  /**
   * Why there is no name, nor anything else about what the exercise is: its coach deleted it, or it
   * is another coach's, from before the client changed coaches.
   */
  missing: v.optional(v.union(v.literal('deleted'), v.literal('private'))),
  /** Oldest first. */
  results: v.array(vResult),
  /** The newest result in the step shown, which makes the exercise done in it; null when there is none. */
  done: v.union(vResult, v.null()),
  /** Whether the client left the rest of it out in the step shown. */
  isSkipped: v.boolean(),
  hasComments: v.boolean(),
  /** Whether the client sent a recording that no coach has played yet. Only the coach is told. */
  hasNewRecording: v.boolean(),
  /** What will happen to it once the plan is saved. Only the coach is told. */
  mark: v.optional(vMark),
})
/** A training with everything a screen shows of it. */
export const vShownTraining = v.object({
  id: v.id('trainings'),
  name: v.string(),
  color: vTrainingColor,
  /** What the client decided about it in the step that is shown, and when; null while it is open. */
  decision: v.union(v.null(), v.object({ isSkipped: v.boolean(), date: v.string() })),
  /** On the training itself, not on its exercises. */
  hasComments: v.boolean(),
  exercises: v.array(vExercise),
  /** Missing on strength trainings. */
  kind: v.optional(v.literal('endurance')),
  /** Missing without any. */
  endurance: v.optional(vShownEndurance),
  /** How many exercises come before the endurance; missing where it is last. */
  enduranceAt: v.optional(v.number()),
  /** The same as on an exercise. Those of a new training are all new too. */
  mark: v.optional(vMark),
})

/**
 * The trainings of a plan as a screen shows them. A template has no client, and so no results.
 * `completions` are those of the step that is shown.
 */
export async function showTrainings(
  ctx: QueryCtx,
  trainings: Doc<'trainings'>[],
  about: {
    clientId?: Id<'users'>
    coachId: Id<'users'> | undefined
    completions?: Doc<'completions'>[]
    /** The step shown, for what was done of the endurance in it, and for what was skipped. */
    step?: string
    /** The span of the step shown; without one, nothing is done. */
    span?: StepSpan | null
    /** The lines of exercises with new recordings, for the coach. */
    newRecordings?: Set<Id<'exercises'>>
    /** Whether to show them as they will be once the plan is saved, for the coach; `trainings` are that already. */
    isPlanned?: boolean
  },
) {
  const { clientId, coachId, completions = [], step, span = null, newRecordings, isPlanned = false } = about
  const exercisesOf = isPlanned ? plannedExercises : activeExercises
  return await Promise.all(
    trainings.map(async (training) => {
      const { _id, name, color, kind } = training
      const exercises = await exercisesOf(ctx, _id)
      const skipped = clientId && step !== undefined ? await skippedIn(ctx, _id, step) : null
      const decided = completions.find(({ trainingId }) => trainingId === _id)
      return {
        id: _id,
        name,
        color,
        decision: decided ? { isSkipped: decided.isSkipped ?? false, date: decided.date } : null,
        hasComments: await hasComments(ctx, _id),
        kind,
        mark: isPlanned ? markOfTraining(training) : undefined,
        endurance: await showEndurance(ctx, training, { clientId, step, isSkipped: skipped?.has(ENDURANCE) ?? false }),
        enduranceAt: training.parts && placeOfEndurance(exercises, training.exerciseOrder),
        exercises: await Promise.all(
          exercises.map(async (exercise) => {
            const { sets, measure, target, weight, rir, note, load, level, rest } = exercise
            const results = clientId ? await resultsOf(ctx, exercise, clientId) : []
            const done = span ? results.findLast((result) => isInSpan(result, span)) : undefined
            return {
              id: exercise._id,
              ...(await whatIs(ctx, exercise, coachId)),
              sets,
              measure,
              target,
              weight,
              load,
              level,
              rest,
              rir,
              note,
              results: results.map(shown),
              done: done ? shown(done) : null,
              isSkipped: skipped?.has(exercise._id) ?? false,
              hasComments: await hasComments(ctx, _id, exercise._id),
              hasNewRecording: newRecordings?.has(lineOf(exercise)) ?? false,
              mark: isPlanned ? markOfExercise(exercise) : undefined,
            }
          }),
        ),
      }
    }),
  )
}

/** A client's newest results of an exercise, oldest first, with those from the plans it was copied from. */
async function resultsOf(ctx: QueryCtx, exercise: Doc<'exercises'>, clientId: Id<'users'>) {
  const first = lineOf(exercise)
  const ofFirst = await ctx.db
    .query('results')
    .withIndex('by_exerciseId_and_date', (q) => q.eq('exerciseId', first))
    .order('desc')
    .take(MAX_RESULTS_SHOWN)
  const ofCopies = await ctx.db
    .query('results')
    .withIndex('by_clientId_and_lineId_and_date', (q) => q.eq('clientId', clientId).eq('lineId', first))
    .order('desc')
    .take(MAX_RESULTS_SHOWN)
  return [...ofFirst, ...ofCopies]
    .sort((a, b) => a.date.localeCompare(b.date) || a._creationTime - b._creationTime)
    .slice(-MAX_RESULTS_SHOWN)
}

const shown = ({ _id, date, sets }: Doc<'results'>) => ({ id: _id, date, sets })
