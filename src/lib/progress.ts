import type { FunctionReturnType } from 'convex/server'
import type { TFunction } from 'i18next'
import type { api } from '../../convex/_generated/api'
import type { Language } from '../i18n'

export type ClientPage = NonNullable<FunctionReturnType<typeof api.trainings.ofClient>>
export type Training = ClientPage['trainings'][number]
export type Exercise = Training['exercises'][number]
export type Result = Exercise['results'][number]

/** An exercise's name, or why there is none to show. */
export const nameOf = ({ name, missing }: Pick<Exercise, 'name' | 'missing'>, t: TFunction) =>
  missing ? t(`client.missing.${missing}`) : name

/** What a graph shows. Weight and reps have different scales, so they never share one. */
export type Quantity = 'kg' | 'reps' | 'seconds'
export type Point = { result: Result; value: number }

/** The result of a day, and the latest one from before it. */
export function resultsAround(results: Result[], day: string): { now?: Result; before?: Result } {
  return {
    now: results.findLast(({ date }) => date === day),
    before: results.findLast(({ date }) => date < day),
  }
}

/** What to aim for in a set, such as "6–10" or "45–60 s"; `fallback` when the coach left it empty. */
/** The coach's weight, such as "60–70 kg"; empty when they gave none. */
export const weightOf = ({ weight }: Pick<Exercise, 'weight'>) => {
  const kilos = weight?.replace(/\s*kg$/i, '')
  return kilos ? `${kilos} kg` : ''
}

export const aimOf = ({ target, measure }: Pick<Exercise, 'target' | 'measure'>, fallback: string) =>
  target ? `${target}${UNITS[measure]}` : fallback

/** What an exercise's progress can be shown in, the most telling first. */
export function quantitiesOf({ measure, results }: Pick<Exercise, 'measure' | 'results'>): Quantity[] {
  const hasWeight = results.some(({ sets }) => sets.some(({ kg }) => kg !== null))
  return hasWeight ? ['kg', measure] : [measure]
}

/** The best set of each result, oldest first. Results without a weight are not on the weight graph. */
export function pointsOf(results: Result[], quantity: Quantity): Point[] {
  return results.flatMap((result) => {
    const values = result.sets.flatMap(({ amount, kg }) => (quantity === 'kg' ? (kg ?? []) : amount))
    return values.length > 0 ? [{ result, value: Math.max(...values) }] : []
  })
}

/** Round numbers around the values, for the graph's lines. */
export function ticksFor(values: number[]): number[] {
  const min = Math.min(...values)
  const max = Math.max(...values)
  const rough = Math.max((max - min) / 4, 1)
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 5, 10].map((times) => times * power).find((size) => size >= rough)!
  const first = Math.floor(min / step)
  // At least one step apart, also when all the values are the same.
  const last = Math.max(Math.ceil(max / step), first + 1)
  return Array.from({ length: last - first + 1 }, (_, index) => (first + index) * step)
}

export const formatNumber = (value: number, language: Language) =>
  new Intl.NumberFormat(language, { maximumFractionDigits: 2 }).format(value).replace('-', '−')

const UNITS: Record<Quantity, string> = { kg: ' kg', reps: '', seconds: ' s' }

/** Such as "8, 8, 7 × 16 kg", or each set on its own when the weight changed. */
export function formatSets(sets: Result['sets'], measure: Exercise['measure'], language: Language): string {
  const number = (value: number) => formatNumber(value, language)
  const unit = UNITS[measure]
  const weight = (kg: number | null) => (kg === null ? '' : ` × ${number(kg)} kg`)
  const first = sets[0]?.kg ?? null
  if (sets.every(({ kg }) => kg === first)) {
    return `${sets.map(({ amount }) => number(amount)).join(', ')}${unit}${weight(first)}`
  }
  return sets.map(({ amount, kg }) => `${number(amount)}${unit}${weight(kg)}`).join(', ')
}

/** The first and the latest value with their unit; null without results. */
export function changeOf(points: Point[], quantity: Quantity, language: Language) {
  const first = points[0]
  const last = points.at(-1)
  if (!first || !last) return null
  return {
    from: first.value === last.value ? null : formatNumber(first.value, language),
    to: `${formatNumber(last.value, language)}${UNITS[quantity]}`,
  }
}

/** The trainings of the round the client is at that are neither completed nor skipped yet. */
export const leftOf = ({ trainings, current, shown }: Pick<ClientPage, 'trainings' | 'current' | 'shown'>) =>
  current !== null && current === shown ? trainings.filter(({ decision }) => !decision).map(({ name }) => name) : []
