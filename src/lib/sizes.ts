import { ConvexError } from 'convex/values'
import type { TFunction } from 'i18next'
import type { Side } from '../../convex/model/bodyFigure'
import { EARLIEST_DATE } from '../../convex/model/dates'
import type { BodyPart } from '../../convex/model/bodyParts'
import type { BodyPlace } from '../../convex/model/bodyPlaces'
import { MAX_SIZE, MEASURES, MIN_SIZE, type Measure, type Sizes, type SizesPoint } from '../../convex/model/sizes'
import type { Scale } from '../components/Ruler'
import type { Language } from '../i18n'
import { dayTime } from './dates'

/** Such as "84.0 cm": always with the decimal, so that sizes below each other line up. */
export const sizeText = (cm: number, language: Language) => `${new Intl.NumberFormat(language, { minimumFractionDigits: 1 }).format(cm)} cm`

/** Such as "Chest 104.0; Arm 37.5": short, and not split by commas, which decimals may have too. */
export const listSizes = (sizes: Sizes, t: TFunction, language: Language) =>
  MEASURES.flatMap((measure) => {
    const cm = sizes[measure]
    return cm === undefined ? [] : [`${t(`sizes.names.${measure}`)} ${new Intl.NumberFormat(language, { minimumFractionDigits: 1 }).format(cm)}`]
  }).join('; ')

/** Each measure's own colour, on the graph and in the list, whatever else is shown. The light ones need a black outline. */
export const MEASURE_COLORS: Record<Measure, string> = {
  chest: '#c98500',
  shoulders: '#ff9a80',
  arm: '#ffd100',
  waist: '#111111',
  hips: '#c22a06',
  thigh: '#6c1200',
  calf: '#ffeccc',
}

/** The ruler for a size: a mark every 0.1 cm, a number every centimetre. */
export const SIZE_SCALE: Scale = { step: 0.1, gap: 14, labelEvery: 1, longEvery: 1, midEvery: 0.5, min: MIN_SIZE, max: MAX_SIZE }
/** Where the ruler rests before the first entry. */
export const SIZE_RESTS: Record<Measure, number> = { chest: 100, shoulders: 115, arm: 33, waist: 80, hips: 100, thigh: 55, calf: 37 }

/**
 * Where to measure, on the figure: the parts in yellow and a dot. What there are two of is measured
 * on the client's right, which is at our left from the front and at our right from the back.
 */
export const MEASURE_PLACES: Record<Measure, { side: Side; parts: BodyPart[]; isRightOnly: boolean; dot: BodyPlace }> = {
  chest: { side: 'front', parts: ['chest'], isRightOnly: false, dot: { side: 'front', x: 100, y: 108 } },
  shoulders: { side: 'front', parts: ['shoulders'], isRightOnly: false, dot: { side: 'front', x: 50, y: 95 } },
  arm: { side: 'front', parts: ['biceps'], isRightOnly: true, dot: { side: 'front', x: 46, y: 133 } },
  waist: { side: 'front', parts: ['abs'], isRightOnly: false, dot: { side: 'front', x: 100, y: 156 } },
  hips: { side: 'back', parts: ['glutes'], isRightOnly: false, dot: { side: 'back', x: 100, y: 216 } },
  thigh: { side: 'front', parts: ['quads', 'adductors'], isRightOnly: true, dot: { side: 'front', x: 69, y: 240 } },
  calf: { side: 'back', parts: ['calves'], isRightOnly: true, dot: { side: 'back', x: 131, y: 330 } },
}

type Value = { day: string; cm: number }
export type SizeHistory = Partial<Record<Measure, { first: Value; last: Value }>>

/** The first and the last real value of each measure; the last may be in an older entry than the newest one. */
export function historyOf(points: SizesPoint[]): SizeHistory {
  const history: SizeHistory = {}
  for (const { day, sizes } of points) {
    for (const measure of MEASURES) {
      const cm = sizes[measure]
      if (cm !== undefined) history[measure] = { first: history[measure]?.first ?? { day, cm }, last: { day, cm } }
    }
  }
  return history
}

/** How far apart the names at the ends of the lines are, in per cent of the graph's height: seven of them have room. */
export const LABEL_GAP = 13

/**
 * Where the names go so that none covers another, as near to their lines as that allows. The lines'
 * own places come from the top down, and stay in that order.
 */
export function spreadLabels(tops: number[]): number[] {
  // Without the gaps it is enough that no place is above the one before: those that are share their average.
  const groups: { sum: number; count: number }[] = []
  tops.forEach((top, index) => {
    let group = { sum: top - index * LABEL_GAP, count: 1 }
    for (let above = groups.at(-1); above && above.sum / above.count > group.sum / group.count; above = groups.at(-1)) {
      group = { sum: group.sum + above.sum, count: group.count + above.count }
      groups.pop()
    }
    groups.push(group)
  })
  const lowest = 100 - LABEL_GAP / 2 - (tops.length - 1) * LABEL_GAP
  return groups
    .flatMap(({ sum, count }) => Array<number>(count).fill(sum / count))
    .map((top, index) => Math.max(LABEL_GAP / 2, Math.min(lowest, top)) + index * LABEL_GAP)
}

/** The free part of the graph's height above the highest line and below the lowest one, in per cent. */
const EDGE = 7.5
/** The least the height stands for, in centimetres, so that a millimetre doesn't look like a mountain. */
const MIN_SPAN = 2

type Mark = { left: number; top: number }
export type SizeLine = {
  measure: Measure
  first: Value
  last: Value
  /** One for each time it was measured. */
  marks: Mark[]
  /** From the common point on through the marks, for an SVG of 100 by 100. */
  path: string
  labelTop: number
}

/**
 * How much each of these measures has changed since its own first value, in per cent of the graph's
 * width and height; the lines come from the top one at the end down. The width is from the first to
 * the last day any of them has. All lines begin at one point, at the left; one that was first
 * measured later goes level from there to its first mark. Null until one of them was measured twice.
 */
export function placeSizes(points: SizesPoint[], measures: readonly Measure[]) {
  const series = MEASURES.filter((measure) => measures.includes(measure))
    .map((measure) => ({
      measure,
      values: points.flatMap(({ day, sizes }): Value[] => (sizes[measure] === undefined ? [] : [{ day, cm: sizes[measure] }])),
    }))
    .filter(({ values }) => values.length > 0)
  if (!series.some(({ values }) => values.length > 1)) return null

  const from = series.map(({ values }) => values[0]!.day).reduce((a, b) => (a < b ? a : b))
  const to = series.map(({ values }) => values.at(-1)!.day).reduce((a, b) => (a > b ? a : b))
  let [low, high] = [0, 0]
  for (const { values } of series) {
    for (const { cm } of values) {
      low = Math.min(low, cm - values[0]!.cm)
      high = Math.max(high, cm - values[0]!.cm)
    }
  }
  const spare = Math.max(0, MIN_SPAN - (high - low)) / 2
  high += spare
  low -= spare
  const topOf = (change: number) => EDGE + ((100 - 2 * EDGE) * (high - change)) / (high - low)
  const leftOf = (day: string) => (100 * (dayTime(day) - dayTime(from))) / (dayTime(to) - dayTime(from))
  const zero = topOf(0)

  const placed = series
    .map(({ measure, values }) => {
      const [first, last] = [values[0]!, values.at(-1)!]
      const marks = values.map(({ day, cm }) => ({ left: leftOf(day), top: topOf(cm - first.cm) }))
      const corners = marks[0]!.left > 0 ? [{ left: 0, top: zero }, ...marks] : marks
      const path = corners.map(({ left, top }, index) => `${index > 0 ? 'L' : 'M'}${left} ${top}`).join('')
      return { measure, first, last, marks, path }
    })
    // Those that end at the same height stay in the order of the list.
    .sort((a, b) => a.marks.at(-1)!.top - b.marks.at(-1)!.top)
  const labelTops = spreadLabels(placed.map(({ marks }) => marks.at(-1)!.top))
  const lines: SizeLine[] = placed.map((line, index) => ({ ...line, labelTop: labelTops[index]! }))
  return { from, to, zero, lines }
}

/** After so many whole weeks it is time to measure again. */
const DAYS_BETWEEN = 7
const DAY_MS = 24 * 60 * 60 * 1000
/** How many whole weeks ago a day was; 0 is not a week yet. */
export const weeksSince = (day: string, today: string) => Math.max(0, Math.floor((dayTime(today) - dayTime(day)) / (DAYS_BETWEEN * DAY_MS)))

/**
 * Why a change to an entry failed, when trying again wouldn't help; null for anything else. With
 * `isMoving`, an entry can't take the place of the one that is there.
 */
export function sizesProblem(error: unknown, t: TFunction, isMoving = false): string | null {
  const { code, count } = (error instanceof ConvexError ? error.data : null) ?? {}
  if (code === 'SIZES_NOT_FOUND') return t('measurements.gone')
  if (code === 'SIZES_CHANGED') return t('measurements.justChanged')
  if (code === 'DAY_TAKEN') return isMoving ? t('sizes.taken', { count }) : t('measurements.justTaken')
  if (code === 'INVALID_DATE') return t('measurements.wrongDate', { year: EARLIEST_DATE.slice(0, 4) })
  if (code === 'INVALID_SIZE') return t('sizes.wrongSize', { min: MIN_SIZE, max: MAX_SIZE })
  if (code === 'SIZES_EMPTY') return t('sizes.nothingToSave')
  return null
}
