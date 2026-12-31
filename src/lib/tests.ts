import { ConvexError } from 'convex/values'
import type { TFunction } from 'i18next'
import type { FunctionReturnType } from 'convex/server'
import type { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { EARLIEST_DATE } from '../../convex/model/dates'
import type { Level } from '../../convex/model/endurance'
import { MAX_CLIENT_TESTS, MAX_OWN_TESTS, type TestFields } from '../../convex/model/ownTests'
import {
  BUILT_IN,
  changeSince,
  isBuiltIn,
  leftIn,
  limitsOf,
  numberOf,
  QUANTITIES,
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
import { KM, METERS, PULSE, TOTAL_MINUTES } from './enduranceScales'
import { formatNumber, ticksFor } from './progress'
import type { TrendLevel } from './trend'
import { KG, REPS } from './workoutScales'

type Described = TestShape & { name: string; how: string }
export type BuiltInTest = Described & {
  id: TestKey
  /** The level of endurance trainings it measures. */
  level: Level
}
/** The client's copy of a test their coach made. It takes no set time, and measures no level. */
export type OwnTest = Described & {
  id: Id<'clientTests'>
  decides: TestFields['decides']
  /** Whether the signed-in coach is the one who added it. */
  isMine: boolean
  level?: undefined
  seconds?: undefined
}
/** A test as it is shown: what it measures, with its name and instructions. */
export type Test = BuiltInTest | OwnTest

/** Those of a client that a coach added, in the order they were. */
export const ownTestsOf = (latest: FunctionReturnType<typeof api.tests.latest>): OwnTest[] =>
  latest.flatMap(({ test, own }) => (own && !isBuiltIn(test) ? [{ ...own, id: test }] : []))

/** The tests every client has, in the person's language. */
export const builtInTests = (t: TFunction): BuiltInTest[] =>
  TEST_KEYS.map((id) => ({ ...BUILT_IN[id], id, name: t(`tests.builtIn.${id}.name`), how: t(`tests.builtIn.${id}.how`) }))

/** What a coach's own test measures is called: the pulse is the average one. */
const ownQuantityName = (what: ShownQuantity, t: TFunction) => (what === 'pulse' ? t('tests.averagePulse') : t(`tests.quantities.${what}`))

/** What a number of the test is called: "Pulse", and "Pulse, last 20 min" where only that counts. */
export function quantityName({ id }: Pick<Test, 'id'>, what: ShownQuantity, t: TFunction): string {
  if (!isBuiltIn(id)) return ownQuantityName(what, t)
  return id === 'threshold' && what === 'pulse' ? t('tests.pulseLast20') : t(`tests.quantities.${what}`)
}

/** The same with its unit, where there is only one: "Weight, kg". */
export const withUnit = (what: Quantity, t: TFunction) =>
  [ownQuantityName(what, t), what === 'distance' || what === 'time' || what === 'reps' ? null : UNIT_OF[what]].filter(Boolean).join(', ')

/** What a test measures in one line: "Time, average pulse". */
export function measuresText(measures: TestFields['measures'], t: TFunction): string {
  const names = measures.map(({ what }) => ownQuantityName(what, t))
  return names.map((name, index) => (index === 0 ? name : name.toLowerCase())).join(', ')
}

/** What can be better in a test: more or less of anything it measures. */
export const betterChoices = (measures: TestFields['measures'], t: TFunction) =>
  measures.flatMap(({ what }) =>
    [false, true].map((isLessBetter) => ({ what, isLessBetter, text: t(`tests.better.${what}.${isLessBetter ? 'less' : 'more'}`) })),
  )

/** The test with other things to measure, in the order of the list. What decides stays while it is among them, else it is the first choice again. */
export function withMeasures<Fields extends Pick<TestFields, 'measures' | 'decides'>>(fields: Fields, ticked: TestFields['measures']): Fields {
  const measures = QUANTITIES.flatMap((what) => ticked.find((measure) => measure.what === what) ?? [])
  const isThere = measures.some(({ what }) => what === fields.decides.what)
  const [first] = measures
  return { ...fields, measures, ...(!isThere && first && { decides: { what: first.what, isLessBetter: false } }) }
}

const unitOf = ({ measures }: TestShape, what: ShownQuantity) => measures.find((measure) => measure.what === what)?.unit

/** One decimal always, so that results stand out by it: "10.5 km/h", "17.0 km/h". */
const formatSpeed = (tenths: number, language: Language) =>
  `${new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(tenths / 10)} km/h`

/** To the metre, which a short distance needs: "5.25", "0.085". */
const formatKm = (meters: number, language: Language) => new Intl.NumberFormat(language, { maximumFractionDigits: 3 }).format(meters / 1000)

/** A number of a test, given in its base unit, with the unit it is shown in. */
export function numberText(test: TestShape, what: ShownQuantity, value: number, t: TFunction, language: Language): string {
  const unit = unitOf(test, what)
  if (what === 'distance') return unit === 'km' ? `${formatKm(value, language)} km` : `${value} m`
  if (what === 'time') return unit === 'min' ? formatTime(value) : `${value} s`
  if (what === 'weight') return `${formatNumber(value / 10, language)} kg`
  if (what === 'pulse') return t('endurance.bpm', { number: value })
  if (what === 'speed') return formatSpeed(value, language)
  if (what === 'pace') return formatPace(value)
  return String(value)
}

/** What was set on the rulers of a test; null for one that was emptied or can't be right. */
export type Typed = Partial<Record<Quantity, number | null>>

/**
 * What is entered for a result: all the test measures. One that is corrected (`had`) keeps what the test
 * no longer measures, and needn't get what it measures only since then.
 */
export const enteredIn = (test: TestShape, had?: Numbers): { what: Quantity; isOptional: boolean }[] => [
  ...test.measures.map(({ what }) => ({ what, isOptional: had !== undefined && had[what] === undefined })),
  ...(had ? leftIn(test, had) : []).map((what) => ({ what, isOptional: false })),
]

/** The numbers set for it, over those it had, without what was emptied. */
export const numbersIn = (test: TestShape, typed: Typed, had?: Numbers): Numbers =>
  Object.fromEntries(
    enteredIn(test, had).flatMap(({ what }) => {
      const value = typed[what] === undefined ? had?.[what] : typed[what]
      return value == null ? [] : [[what, value]]
    }),
  )

/** What a result is shown by, each number as text, also what the test measured only when it was entered. */
export const resultFacts = (test: TestShape, numbers: Numbers, t: TFunction, language: Language) =>
  [...shownIn(test), ...leftIn(test, numbers)].flatMap((what) => {
    const value = numberOf(test, numbers, what)
    return value === null ? [] : [{ what, text: numberText(test, what, value, t, language) }]
  })

/** A result in one line: "1420 m, 17.0 km/h". */
export const resultText = (test: TestShape, numbers: Numbers, t: TFunction, language: Language) =>
  resultFacts(test, numbers, t, language)
    // Alone it has no icon or name to say what it counts.
    .map(({ what, text }) => (what === 'reps' ? `${text} ${t('workout.units.reps')}` : text))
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

/** The time of a test that is kept in seconds. The limits come from the test. */
export const WHOLE_SECONDS: Scale = {
  step: 1,
  gap: 12,
  labelEvery: 5,
  longEvery: 5,
  further: [
    { from: 120, step: 5, gap: 12, labelEvery: 30, longEvery: 30, midEvery: 15 },
    { from: 600, step: 30, gap: 12, labelEvery: 120, longEvery: 120, midEvery: 60 },
  ],
  min: 1,
  max: 3600,
}

/**
 * How a quantity is set: the ruler's marks and unit, how many base units one of its units has, and the
 * finest that can be typed. In a bigger unit that is fine enough for every whole metre and second, so
 * that results entered before the unit was changed can be set too.
 */
type RulerLook = { scale: Scale; unit: string; base: number; precision: number }
const RULERS: Record<Exclude<Quantity, 'distance' | 'time'> | 'm' | 'km' | 's' | 'min', RulerLook> = {
  m: { scale: METERS, unit: 'm', base: 1, precision: 1 },
  km: { scale: KM, unit: 'km', base: 1000, precision: 0.001 },
  s: { scale: WHOLE_SECONDS, unit: 's', base: 1, precision: 1 },
  min: { scale: TOTAL_MINUTES, unit: 'min', base: 60, precision: 0.01 },
  weight: { scale: KG, unit: 'kg', base: 10, precision: 0.1 },
  reps: { scale: REPS, unit: '', base: 1, precision: 1 },
  pulse: { scale: PULSE, unit: 'bpm', base: 1, precision: 1 },
  speed: { scale: { step: 0.1, gap: 14, labelEvery: 1, longEvery: 1, midEvery: 0.5, min: 1, max: 60 }, unit: 'km/h', base: 10, precision: 0.1 },
}

/**
 * The ruler for a number of the test. Everything it takes and gives is in its `unit`, which `inUnit`
 * turns base units into; `rest` is where it is while empty.
 */
export function rulerOf(test: Test, what: Quantity, last: number | undefined): RulerLook & { rest: number; inUnit: (value: number) => number } {
  const look = RULERS[what === 'distance' ? (unitOf(test, what) === 'km' ? 'km' : 'm') : what === 'time' ? (unitOf(test, what) === 'min' ? 'min' : 's') : what]
  const { min, max } = limitsOf(test, what)
  const step = test.measures.find((measure) => measure.what === what)?.step
  const rest =
    what === 'pulse' && test.level !== undefined
      ? restingAt({ what, last, level: test.level })
      : what === 'distance' && test.seconds !== undefined
        ? restingAt({ what: 'meters', last, efforts: [{ level: test.level, seconds: test.seconds }], paces: {}, step: 10 })
        : restingAt({ what: 'measured', quantity: what === 'time' && unitOf(test, what) === 'min' ? 'minutes' : what, last })
  const digits = Math.max(0, Math.round(-Math.log10(look.precision)))
  const inUnit = (value: number) => Number((value / look.base).toFixed(digits))
  return {
    ...look,
    precision: step === undefined ? look.precision : step / look.base,
    scale: { ...look.scale, min: inUnit(min), max: inUnit(max) },
    rest: inUnit(rest),
    inUnit,
  }
}

/** The units of what is always in the same one. */
const UNIT_OF: Record<Exclude<ShownQuantity, 'distance' | 'time' | 'reps'>, string> = {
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
  const unit = unitOf(test, what) ?? (what === 'distance' ? 'm' : what === 'time' ? 's' : what === 'reps' ? null : UNIT_OF[what])
  const sign = isLessBetter ? -1 : 1
  const found = results.flatMap(({ day, numbers }) => {
    const value = numberOf(test, numbers, what)
    return value === null ? [] : [{ day, value }]
  })
  const values = found.map(({ value }) => value)
  // One value alone gets some room above and below.
  const around = new Set(values).size === 1 ? values.flatMap((value) => [value * 0.98, value * 1.02]) : values
  // Minutes are divided by whole ones, not by round numbers of seconds.
  const size = unit === 'min' ? 60 : 1
  const nameOf = (value: number) => {
    if (what === 'pace') return formatClock(value)
    if (unit === 'km') return formatKm(value, language)
    return formatNumber(what === 'speed' || what === 'weight' ? value / 10 : value / size, language)
  }
  const levels: TrendLevel[] =
    found.length === 0 ? [] : ticksFor(around.map((value) => value / size)).map((tick) => ({ value: sign * tick * size, label: nameOf(tick * size) }))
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
  if (code === 'TEST_NOT_FOUND') return t('tests.gone')
  if (code === 'RESULT_NOT_FOUND') return t('measurements.gone')
  if (code === 'RESULT_CHANGED') return t('measurements.justChanged')
  if (code === 'DAY_TAKEN') return t('measurements.justTaken')
  if (code === 'INVALID_DATE') return t('measurements.wrongDate', { year: EARLIEST_DATE.slice(0, 4) })
  if (code === 'INVALID_RESULT') return t('tests.invalid')
  return null
}

/** Only what a coach can adjust. */
export const fieldsOf = ({ name, how, measures, decides }: TestFields): TestFields => ({ name, how, measures, decides })

/** `changes` with what is different in `next` than in the `fields` shown. What decides is one of what is measured, so the two go together. */
export const withChanges = (changes: Partial<TestFields>, fields: TestFields, next: TestFields): Partial<TestFields> => ({
  ...changes,
  ...(next.name !== fields.name && { name: next.name }),
  ...(next.how !== fields.how && { how: next.how }),
  ...((next.measures !== fields.measures || next.decides !== fields.decides) && { measures: next.measures, decides: next.decides }),
})

/**
 * What is being added to a client: the chosen one of the coach's tests, or of those taken off the client
 * before, and what was adjusted in any of them so far.
 */
export type Adding = { chosenId?: Id<'ownTests'> | Id<'clientTests'>; changes: Record<string, Partial<TestFields>> }

/** A test before anything is filled in. */
export const NO_FIELDS: TestFields = { name: '', how: '', measures: [], decides: { what: 'distance', isLessBetter: false } }

/** What is still missing in a test, which the browser doesn't say: it lets spaces through. */
export const missingIn = ({ how, measures }: TestFields, t: TFunction): string | null =>
  how.trim() === '' ? t('tests.howMissing') : measures.length === 0 ? t('tests.nothingTicked') : null

/** Whether a test wasn't saved because it is no longer as the coach saw it. */
export const isTestChanged = (error: unknown) => error instanceof ConvexError && error.data?.code === 'TEST_CHANGED'

/** Why a test wasn't saved, when trying again wouldn't help; null for anything else. `of` is whose tests there may be too many of. */
export function testProblem(error: unknown, of: 'coach' | 'client', t: TFunction): string | null {
  const code = error instanceof ConvexError ? error.data?.code : null
  if (code === 'HOW_MISSING') return t('tests.howMissing')
  if (code === 'TEST_NOT_FOUND') return t('tests.gone')
  if (isTestChanged(error)) return t('tests.justChanged')
  if (code === 'TOO_MANY_TESTS') return of === 'coach' ? t('tests.tooManyOwn', { max: MAX_OWN_TESTS }) : t('tests.tooManyOfClient', { max: MAX_CLIENT_TESTS })
  return null
}
