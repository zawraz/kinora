import { ConvexError } from 'convex/values'
import type { TFunction } from 'i18next'
import { EARLIEST_DATE } from '../../convex/model/dates'
import type { Level } from '../../convex/model/endurance'
import {
  BUILT_IN,
  changeSince,
  limitsOf,
  numberOf,
  shownIn,
  TEST_KEYS,
  type Numbers,
  type Quantity,
  type ShownQuantity,
  type TestKey,
  type TestShape,
} from '../../convex/model/tests'
import type { Scale } from '../components/Ruler'
import type { Language } from '../i18n'
import { formatClock, formatPace, formatTime, restingAt } from './endurance'
import { KM, METERS, MINUTES, PULSE } from './enduranceScales'
import { formatNumber, ticksFor } from './progress'
import type { TrendLevel } from './trend'
import { WEIGHT_SCALE } from './weights'

/** A test as it is shown: what it measures, with its name and instructions. */
export type Test = TestShape & {
  id: TestKey
  name: string
  how: string
  /** The level of endurance trainings it measures. */
  level: Level
}

/** The tests every client has, in the person's language. */
export const builtInTests = (t: TFunction): Test[] =>
  TEST_KEYS.map((id) => ({ ...BUILT_IN[id], id, name: t(`tests.builtIn.${id}.name`), how: t(`tests.builtIn.${id}.how`) }))

/** What a number of the test is called: "Pulse", and "Pulse, last 20 min" where only that counts. */
export const quantityName = ({ id }: Pick<Test, 'id'>, what: ShownQuantity, t: TFunction) =>
  id === 'threshold' && what === 'pulse' ? t('tests.pulseLast20') : t(`tests.quantities.${what}`)

const unitOf = ({ measures }: TestShape, what: ShownQuantity) => measures.find((measure) => measure.what === what)?.unit

/** One decimal always, so that results stand out by it: "10.5 km/h", "17.0 km/h". */
const formatSpeed = (tenths: number, language: Language) =>
  `${new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(tenths / 10)} km/h`

/** A number of a test, given in its base unit, with the unit it is shown in. */
export function numberText(test: TestShape, what: ShownQuantity, value: number, t: TFunction, language: Language): string {
  const unit = unitOf(test, what)
  if (what === 'distance') return unit === 'km' ? `${formatNumber(value / 1000, language)} km` : `${value} m`
  if (what === 'time') return unit === 'min' ? formatTime(value) : `${value} s`
  if (what === 'weight') return `${formatNumber(value / 10, language)} kg`
  if (what === 'pulse') return t('endurance.bpm', { number: value })
  if (what === 'speed') return formatSpeed(value, language)
  if (what === 'pace') return formatPace(value)
  return String(value)
}

/** What a result is shown by, each number as text. */
export const resultFacts = (test: TestShape, numbers: Numbers, t: TFunction, language: Language) =>
  shownIn(test).flatMap((what) => {
    const value = numberOf(test, numbers, what)
    return value === null ? [] : [{ what, text: numberText(test, what, value, t, language) }]
  })

/** A result in one line: "1420 m, 17.0 km/h". */
export const resultText = (test: TestShape, numbers: Numbers, t: TFunction, language: Language) =>
  resultFacts(test, numbers, t, language)
    .map(({ text }) => text)
    .join(', ')

/** What comes after the timer: "enter your pulse and how far you got". */
export const nextText = ({ measures }: TestShape, t: TFunction, language: Language) =>
  t('tests.enter', { what: new Intl.ListFormat(language).format(measures.map(({ what }) => t(`tests.toEnter.${what}`))) })

/** How a result compares to the one before: "+60 m", "8 s/km faster". */
export function changeText(test: TestShape, { is, by }: NonNullable<ReturnType<typeof changeSince>>, t: TFunction, language: Language): string {
  const { what, isLessBetter = false } = test.decides
  if (is === 'same') return t('tests.same')
  if (what === 'pace') return t(is === 'better' ? 'tests.faster' : 'tests.slower', { number: by })
  return `${(is === 'better') === isLessBetter ? '−' : '+'}${numberText(test, what, by, t, language)}`
}

/** How a quantity is set: the ruler's marks and unit, and how many base units one of its units has. */
type RulerLook = { scale: Scale; unit: string; base: number; precision: number }
const RULERS: Record<Exclude<Quantity, 'distance' | 'time'> | 'm' | 'km' | 's' | 'min', RulerLook> = {
  m: { scale: METERS, unit: 'm', base: 1, precision: 1 },
  km: { scale: KM, unit: 'km', base: 1000, precision: 0.01 },
  s: { scale: { ...PULSE, min: 1 }, unit: 's', base: 1, precision: 1 },
  min: { scale: MINUTES, unit: 'min', base: 60, precision: 0.25 },
  weight: { scale: { ...WEIGHT_SCALE, step: 0.5, midEvery: undefined }, unit: 'kg', base: 10, precision: 0.1 },
  reps: { scale: { ...PULSE, gap: 18 }, unit: '', base: 1, precision: 1 },
  pulse: { scale: PULSE, unit: 'bpm', base: 1, precision: 1 },
  speed: { scale: { step: 0.1, gap: 14, labelEvery: 1, longEvery: 1, midEvery: 0.5, min: 1, max: 60 }, unit: 'km/h', base: 10, precision: 0.1 },
}

/** Where a ruler rests when a test has neither a usual number nor an earlier result. */
const USUAL: Record<'distance' | 'time' | 'weight' | 'reps', number> = { distance: 100, time: 60, weight: 200, reps: 10 }

/** The ruler for a number of the test. Everything it takes and gives is in its `unit`; `rest` is where it is while empty. */
export function rulerOf(test: Test, what: Quantity, last: number | undefined): RulerLook & { rest: number } {
  const look = RULERS[what === 'distance' ? (unitOf(test, what) === 'km' ? 'km' : 'm') : what === 'time' ? (unitOf(test, what) === 'min' ? 'min' : 's') : what]
  const { min, max } = limitsOf(test, what)
  const step = test.measures.find((measure) => measure.what === what)?.step
  const rest =
    what === 'pulse'
      ? restingAt({ what, last, level: test.level })
      : what === 'speed'
        ? restingAt({ what, last })
        : what === 'distance' && test.seconds !== undefined
          ? restingAt({ what: 'meters', last, efforts: [{ level: test.level, seconds: test.seconds }], paces: {}, step: 10 })
          : (last ?? USUAL[what])
  return {
    ...look,
    precision: step === undefined ? look.precision : step / look.base,
    scale: { ...look.scale, min: min / look.base, max: max / look.base },
    rest: rest / look.base,
  }
}

/** The unit in the heading of a graph: "Distance, m". */
const GRAPH_UNITS: Record<Exclude<ShownQuantity, 'distance' | 'time' | 'reps'>, string> = {
  weight: 'kg',
  pulse: 'bpm',
  speed: 'km/h',
  pace: 'min/km',
}

/**
 * The graph of the number that decides. Better is always higher: where less is better, the values are
 * turned round, and the names beside the lines stay as they are.
 */
export function testGraph(test: Test, results: { day: string; numbers: Numbers }[], t: TFunction, language: Language) {
  const { what, isLessBetter = false } = test.decides
  const unit = unitOf(test, what) ?? (what === 'distance' ? 'm' : what === 'time' ? 's' : what === 'reps' ? null : GRAPH_UNITS[what])
  const sign = isLessBetter ? -1 : 1
  const found = results.flatMap(({ day, numbers }) => {
    const value = numberOf(test, numbers, what)
    return value === null ? [] : [{ day, value }]
  })
  const values = found.map(({ value }) => value)
  // One value alone gets some room above and below.
  const around = new Set(values).size === 1 ? values.flatMap((value) => [value * 0.98, value * 1.02]) : values
  const nameOf = (value: number) =>
    what === 'pace' ? formatClock(value) : formatNumber(what === 'speed' || what === 'weight' ? value / 10 : unit === 'km' ? value / 1000 : unit === 'min' ? value / 60 : value, language)
  const levels: TrendLevel[] = found.length === 0 ? [] : ticksFor(around).map((value) => ({ value: sign * value, label: nameOf(value) }))
  return {
    title: [quantityName(test, what, t), unit].filter(Boolean).join(', '),
    points: found.map(({ day, value }) => ({ day, value: sign * value })),
    levels,
    /** The same numbers as text, the oldest first. */
    texts: values.map((value) => numberText(test, what, value, t, language)),
  }
}

/** Why a change to a result failed, when trying again wouldn't help; null for anything else. */
export function resultProblem(error: unknown, t: TFunction): string | null {
  const code = error instanceof ConvexError ? error.data?.code : null
  if (code === 'RESULT_NOT_FOUND') return t('measurements.gone')
  if (code === 'RESULT_CHANGED') return t('measurements.justChanged')
  if (code === 'DAY_TAKEN') return t('measurements.justTaken')
  if (code === 'INVALID_DATE') return t('measurements.wrongDate', { year: EARLIEST_DATE.slice(0, 4) })
  if (code === 'INVALID_RESULT') return t('tests.invalid')
  return null
}
