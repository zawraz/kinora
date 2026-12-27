import { ConvexError } from 'convex/values'
import type { TFunction } from 'i18next'
import type { FunctionReturnType } from 'convex/server'
import type { api } from '../../convex/_generated/api'
import { EARLIEST_DATE } from '../../convex/model/dates'
import { MAX_LIFTS, MAX_STEP, type LiftId, type Max, type MaxPoint } from '../../convex/model/maxes'
import { MAX_KG } from '../../convex/model/trainings'
import type { Scale } from '../components/Ruler'
import type { Language } from '../i18n'
import { restingAt } from './endurance'
import { formatNumber, nameOf } from './progress'
import { KG } from './workoutScales'

/** A client's max lifts: the exercises, how to do the test, and every result. */
export type Maxes = NonNullable<FunctionReturnType<typeof api.maxes.about>>
/** An exercise as it is chosen: its name, or why there is none. */
export type Lift = Pick<Maxes['exercises'][number], 'id' | 'name' | 'missing'>

/** Whether new maxes can be entered in it: not once it is deleted, or another coach's. */
export const canEnter = ({ missing }: Pick<Lift, 'missing'>) => !missing

/** The ruler of the workout, without assisted weights. */
export const MAX_SCALE: Scale = { ...KG, min: MAX_STEP }
/** Where it rests when nothing says what to expect. */
export const MAX_REST = restingAt({ what: 'measured', quantity: 'weight', last: undefined }) / 10

/** What the ruler takes, for saying it. */
export const MAX_LIMITS = { min: MAX_STEP, max: MAX_KG }

/** Such as "Squat 122.5; Bench press 90", in the order of `lifts`; what isn't among them is left out. */
export const listMaxes = (maxes: Max[], lifts: Lift[], t: TFunction, language: Language) =>
  lifts
    .flatMap((lift) => {
      const kg = maxes.find(({ exercise }) => exercise === lift.id)?.kg
      return kg === undefined ? [] : [`${nameOf(lift, t)} ${formatNumber(kg, language)}`]
    })
    .join('; ')

/** The newest max of an exercise, which may be older than the newest result; of those before a day when one is given. */
export function lastMax(points: MaxPoint[], id: LiftId, before?: string): { day: string; kg: number } | undefined {
  for (const { day, maxes } of points.toReversed()) {
    const kg = maxes.find(({ exercise }) => exercise === id)?.kg
    if (kg !== undefined && (before === undefined || day < before)) return { day, kg }
  }
}

/** Why the exercises weren't saved, when trying again wouldn't help; null for anything else. */
export function chooseProblem(error: unknown, t: TFunction): string | null {
  const code = error instanceof ConvexError ? error.data?.code : null
  if (code === 'TEST_CHANGED') return t('tests.justChanged')
  if (code === 'HOW_MISSING') return t('tests.howMissing')
  if (code === 'TOO_MANY_EXERCISES') return t('maxes.tooMany', { max: MAX_LIFTS })
  if (code === 'EXERCISE_NOT_FOUND') return t('maxes.exerciseGone')
  return null
}

/** Why a change to a result failed, when trying again wouldn't help; null for anything else. */
export function maxesProblem(error: unknown, t: TFunction): string | null {
  const code = error instanceof ConvexError ? error.data?.code : null
  if (code === 'RESULT_NOT_FOUND') return t('measurements.gone')
  if (code === 'RESULT_CHANGED') return t('measurements.justChanged')
  if (code === 'DAY_TAKEN') return t('measurements.justTaken')
  if (code === 'INVALID_DATE') return t('measurements.wrongDate', { year: EARLIEST_DATE.slice(0, 4) })
  if (code === 'INVALID_MAX') return t('maxes.invalid', MAX_LIMITS)
  if (code === 'MAXES_EMPTY') return t('maxes.nothingToSave')
  if (code === 'EXERCISES_CHANGED') return t('maxes.justChanged')
  return null
}
