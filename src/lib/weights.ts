import { ConvexError } from 'convex/values'
import type { TFunction } from 'i18next'
import { addDays, EARLIEST_DATE } from '../../convex/model/dates'
import { MAX_WEIGHT, MIN_WEIGHT } from '../../convex/model/weights'
import type { Scale } from '../components/Ruler'
import type { Language } from '../i18n'
import { formatNumber } from './progress'

/** Such as "82.4 kg". */
export const weightText = (kg: number, language: Language) => `${formatNumber(kg, language)} kg`

/** The ruler for a body weight: a mark every 0.1 kg, a number every kilogram. */
export const WEIGHT_SCALE: Scale = {
  step: 0.1,
  gap: 14,
  labelEvery: 1,
  longEvery: 1,
  midEvery: 0.5,
  min: MIN_WEIGHT,
  max: MAX_WEIGHT,
}
/** Where the ruler rests before the first entry. */
export const WEIGHT_REST = 70

/** The times a graph can show, by how many days back they begin; null is from the first entry. */
const TIMES = { month: 30, quarter: 91, year: 365, all: null } as const
export type GraphTime = keyof typeof TIMES
export const GRAPH_TIMES = Object.keys(TIMES) as GraphTime[]

/** The first day of a time that ends today; null when it has none. */
export function firstDayOf(time: GraphTime, today: string): string | null {
  const days = TIMES[time]
  return days === null ? null : addDays(today, -days)
}

/**
 * Why a change to an entry failed, when trying again wouldn't help; null for anything else. With
 * `isMoving`, an entry can't take the place of the one that is there.
 */
export function weightProblem(error: unknown, t: TFunction, language: Language, isMoving = false): string | null {
  const { code, kg } = (error instanceof ConvexError ? error.data : null) ?? {}
  if (code === 'WEIGHT_NOT_FOUND') return t('measurements.gone')
  if (code === 'WEIGHT_CHANGED') return t('measurements.justChanged')
  if (code === 'DAY_TAKEN') return isMoving ? t('weights.taken', { weight: weightText(kg, language) }) : t('measurements.justTaken')
  if (code === 'INVALID_DATE') return t('measurements.wrongDate', { year: EARLIEST_DATE.slice(0, 4) })
  if (code === 'INVALID_WEIGHT') return t('weights.wrongWeight', { min: MIN_WEIGHT, max: MAX_WEIGHT })
  return null
}
