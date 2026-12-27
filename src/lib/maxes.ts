import { ConvexError } from 'convex/values'
import type { TFunction } from 'i18next'
import type { FunctionReturnType } from 'convex/server'
import type { api } from '../../convex/_generated/api'
import { MAX_LIFTS, type LiftId, type MaxPoint } from '../../convex/model/maxes'

/** A client's max lifts: the exercises, how to do the test, and every result. */
export type Maxes = NonNullable<FunctionReturnType<typeof api.maxes.about>>
/** An exercise as it is chosen: its name, or why there is none. */
export type Lift = Pick<Maxes['exercises'][number], 'id' | 'name' | 'missing'>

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
