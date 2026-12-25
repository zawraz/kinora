import { useQuery } from 'convex/react'
import { api } from '../../convex/_generated/api'
import { DEFAULT_SCALE, inScale, isRirTarget, MAX_RIR, type EffortScale, type RirTarget } from '../../convex/model/effort'
import type { Language } from '../i18n'
import { formatNumber, type Exercise, type Result } from './progress'

/** The scale everything about effort is shown in: the coach's own, or for a client the one their coach chose. */
export const useEffortScale = (): EffortScale => useQuery(api.users.me)?.effortScale ?? DEFAULT_SCALE

/** What a set can be rated with in each scale, as the reps left that are saved. */
export const RATINGS: Record<EffortScale, readonly number[]> = {
  rir: [0, 1, 2, 3, 4, MAX_RIR],
  rpe: [4, 3, 2, 1.5, 1, 0.5, 0],
}

/** Whether an exercise is asked about in the scale: an exercise that counts time has no reps left. */
export const hasEffort = (measure: Exercise['measure'], scale: EffortScale) => measure === 'reps' || scale === 'rpe'

/** A rating without the scale's name, such as "2". The last one stands for all the easier sets, too. */
export function formatRating(rir: number, scale: EffortScale, language: Language): string {
  const value = formatNumber(inScale(rir, scale), language)
  if (rir < MAX_RIR) return value
  return scale === 'rir' ? `${value}+` : `≤${value}`
}

/** A target without the scale's name, such as "1–2". The least left is the most effort, so the ends swap in RPE. */
export function formatTarget({ min, max }: RirTarget, scale: EffortScale, language: Language): string {
  const ends = [inScale(min, scale), inScale(max, scale)].sort((a, b) => a - b)
  return [...new Set(ends)].map((end) => formatNumber(end, language)).join('–')
}

/** A target as the coach wrote it in their scale; null when empty, undefined when it can't be one. */
export function readTarget(text: string, scale: EffortScale): RirTarget | null | undefined {
  if (!text.trim()) return null
  const ends = /^\s*(\d+(?:[.,]\d+)?)\s*(?:[-–—]\s*(\d+(?:[.,]\d+)?)\s*)?$/.exec(text)
  if (!ends) return undefined
  const [first, last] = [ends[1]!, ends[2] ?? ends[1]!].map((end) => inScale(Number(end.replace(',', '.')), scale))
  const target = { min: Math.min(first!, last!), max: Math.max(first!, last!) }
  return isRirTarget(target) ? target : undefined
}

/** The coach's target, where there is one to show. */
export const targetIn = ({ rir, measure }: Pick<Exercise, 'rir' | 'measure'>, scale: EffortScale) =>
  hasEffort(measure, scale) ? rir : undefined

/** What is before the numbers. Both scales are called the same in every language. */
export const SCALE_NAMES: Record<EffortScale, string> = { rir: 'RIR', rpe: 'RPE' }

/** The ratings of a result's sets, such as "RIR 3, –, 0"; empty when none is rated. */
export function formatRatings(sets: Result['sets'], scale: EffortScale, language: Language): string {
  if (sets.every(({ rir }) => rir === undefined)) return ''
  const ratings = sets.map(({ rir }) => (rir === undefined ? '–' : formatRating(rir, scale, language)))
  return `${SCALE_NAMES[scale]} ${ratings.join(', ')}`
}

/** Whether a set was harder than the coach asked for: fewer reps were left, which is a higher RPE. */
export const isTooHard = (sets: Result['sets'], target: RirTarget | undefined) =>
  !!target && sets.some(({ rir }) => rir !== undefined && rir < target.min)
