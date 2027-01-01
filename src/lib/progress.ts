import type { FunctionReturnType } from 'convex/server'
import type { TFunction } from 'i18next'
import type { api } from '../../convex/_generated/api'
import { ENDURANCE } from '../../convex/model/trainings'
import i18n, { type Language } from '../i18n'

export type ClientPage = NonNullable<FunctionReturnType<typeof api.trainings.ofClient>>
export type Training = ClientPage['trainings'][number]
export type Exercise = Training['exercises'][number]
export type Result = Exercise['results'][number]

/** The trainings and exercises without those that leave the plan once it is saved. */
export const staying = ({ trainings }: Pick<ClientPage, 'trainings'>): Training[] =>
  trainings
    .filter(({ mark }) => mark !== 'removed')
    .map((training) => ({ ...training, exercises: training.exercises.filter(({ mark }) => mark !== 'removed') }))

/** What a strength training consists of, in its order: the exercises, and the endurance in its place. */
export function itemsOf({ exercises, endurance, enduranceAt = exercises.length }: Training): (Exercise | typeof ENDURANCE)[] {
  return endurance ? [...exercises.slice(0, enduranceAt), ENDURANCE, ...exercises.slice(enduranceAt)] : exercises
}

/** An exercise's name, or why there is none to show. */
export const nameOf = ({ name, missing }: Pick<Exercise, 'name' | 'missing'>, t: TFunction) =>
  missing ? t(`client.missing.${missing}`) : name

/** What a graph shows. Weight and reps have different scales, so they never share one. */
export type Quantity = 'kg' | 'level' | 'reps' | 'seconds'
export type Point = { result: Result; value: number }

/** The coach's weight, such as "60–70 kg"; empty when they gave none, or ask for something else. */
export const weightOf = ({ weight, load }: Pick<Exercise, 'weight' | 'load'>) => {
  if (load) return ''
  const kilos = weight?.replace(/\s*kg$/i, '')
  return kilos ? `${kilos} kg` : ''
}

/** The coach's level on a machine, such as "6–7"; empty when they gave none, or ask for something else. */
export const levelOf = ({ level, load }: Pick<Exercise, 'level' | 'load'>) => (load === 'level' ? (level ?? '') : '')

/** What to aim for in a set, such as "6–10" or "45–60 s"; `fallback` when the coach left it empty. */
export const aimOf = ({ target, measure }: Pick<Exercise, 'target' | 'measure'>, fallback: string) =>
  target ? `${target}${UNITS[measure]}` : fallback

/** What an exercise's progress can be shown in, the most telling first. */
export function quantitiesOf({ measure, load, results }: Pick<Exercise, 'measure' | 'results'> & Partial<Pick<Exercise, 'load'>>): Quantity[] {
  const latest = (what: 'kg' | 'level') => results.findLastIndex(({ sets }) => sets.some((set) => typeof set[what] === 'number'))
  const [kg, level] = [latest('kg'), latest('level')]
  // A weight says the most, as long as the sets are still done with one.
  const isWeightFirst = !load && kg > level
  return [
    ...(isWeightFirst ? (['kg'] as const) : []),
    measure,
    ...(level !== -1 ? (['level'] as const) : []),
    ...(kg !== -1 && !isWeightFirst ? (['kg'] as const) : []),
  ]
}

/** The best set of each result, oldest first. Results without a weight are not on the weight graph, and the same for the resistance. */
export function pointsOf(results: Result[], quantity: Quantity): Point[] {
  return results.flatMap((result) => {
    const values = result.sets.flatMap((set) => (quantity === 'kg' || quantity === 'level' ? (set[quantity] ?? []) : set.amount))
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

const UNITS: Record<Quantity, string> = { kg: ' kg', level: '', reps: '', seconds: ' s' }

/** Such as "8, 8, 7 × 16 kg", or each set on its own when the weight changed. */
export function formatSets(sets: Result['sets'], measure: Exercise['measure'], language: Language): string {
  const apart = setsApart(sets, measure, language)
  if (apart) return apart.weight ? `${apart.amounts} × ${apart.weight}` : apart.amounts
  return sets.map((set) => formatSets([set], measure, language)).join(', ')
}

/** The amounts and the weight or the resistance they share, such as "8, 8, 7" and "16 kg"; null when it changed. */
export function setsApart(sets: Result['sets'], measure: Exercise['measure'], language: Language) {
  const first = sets[0]?.kg ?? null
  const level = sets[0]?.level
  if (sets.some((set) => set.kg !== first || set.level !== level)) return null
  const weight = first === null ? '' : `${formatNumber(first, language)}${UNITS.kg}`
  return {
    amounts: `${sets.map(({ amount }) => formatNumber(amount, language)).join(', ')}${UNITS[measure]}`,
    weight: level === undefined ? weight : i18n.t('client.levelOf', { level, lng: language }),
  }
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

/** Whether there is anything to do in a training. */
export const hasWork = ({ exercises, endurance }: Pick<Training, 'exercises' | 'endurance'>) => exercises.length > 0 || !!endurance

/** Whether the client has begun a training on a day. */
export const isStartedOn = ({ exercises, endurance }: Pick<Training, 'exercises' | 'endurance'>, day: string) =>
  exercises.some(({ done }) => done?.date === day) || endurance?.done?.date === day

/** Whether a client's card on their start screen leads to the timer of this training or its section. */
export function opensTimer({ trainings, current, shown }: Pick<ClientPage, 'trainings' | 'current' | 'shown'>, id: string): boolean {
  const training = trainings.find((each) => each.id === id)
  return !!training?.endurance && current !== null && shown === current && training.decision?.isSkipped !== false
}
