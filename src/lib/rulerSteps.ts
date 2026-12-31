import type { Scale } from '../components/Ruler'

/** How a ruler is marked from one number on: a mark every `step`, `gap` pixels apart, and so on, as in `Scale`. */
export type Stretch = {
  /** On a mark of this stretch and of the one before. */
  from: number
  step: number
  gap: number
  labelEvery: number
  longEvery: number
  midEvery?: number
}

/** All the stretches of a ruler, from zero on; below zero they are the same, mirrored. */
export const stretchesOf = (scale: Scale): Stretch[] => [{ ...scale, from: 0 }, ...(scale.further ?? [])]

/** The stretch a number is in. One where two meet is in the further one, or in the nearer one if it `isInward`. */
export const stretchAt = (scale: Scale, value: number, isInward = false): Stretch =>
  stretchesOf(scale).findLast(({ from }) => from === 0 || (isInward ? Math.abs(value) > from : Math.abs(value) >= from))!

/** How far along the ruler a number is, in pixels from zero. */
export function placeOf(scale: Scale, value: number): number {
  const size = Math.abs(value)
  const all = stretchesOf(scale)
  const place = all.reduce((sum, { from, step, gap }, index) => {
    const to = Math.min(size, all[index + 1]?.from ?? Infinity)
    return to > from ? sum + ((to - from) / step) * gap : sum
  }, 0)
  return value < 0 ? -place : place
}

/** The number at a place on the ruler: the other way round. */
export function numberAt(scale: Scale, place: number): number {
  const { from, step, gap } = stretchesOf(scale).findLast((each) => each.from === 0 || placeOf(scale, each.from) <= Math.abs(place))!
  const value = from + ((Math.abs(place) - placeOf(scale, from)) / gap) * step
  return place < 0 ? -value : value
}

/** The number a key press goes to, before it is put on a mark: one step on, but never past where two stretches meet. */
export function stepFrom(scale: Scale, value: number, by: 1 | -1): number {
  const isInward = value !== 0 && value > 0 !== by > 0
  const stretch = stretchAt(scale, value, isInward)
  const next = Math.abs(value) + (isInward ? -stretch.step : stretch.step)
  const all = stretchesOf(scale)
  const to = all[all.findIndex(({ from }) => from === stretch.from) + 1]?.from ?? Infinity
  const size = isInward ? (stretch.from > 0 ? Math.max(next, stretch.from) : next) : Math.min(next, to)
  return value < 0 || (value === 0 && by < 0) ? -size : size
}

/** Every mark between two places, with how it is drawn. */
export function marksBetween(scale: Scale, first: number, last: number) {
  const all = stretchesOf(scale)
  const [low, high] = [numberAt(scale, first), numberAt(scale, last)]
  return all.flatMap((stretch, index) => {
    const { from, step } = stretch
    const to = all[index + 1]?.from ?? Infinity
    const marks = []
    for (let steps = Math.ceil(low / step - 1e-9); steps <= high / step + 1e-9; steps++) {
      const at = steps * step
      const isHere = Math.abs(at) > to - 1e-9 ? false : from === 0 || Math.abs(at) >= from - 1e-9
      if (isHere) marks.push({ at, mark: Number(at.toFixed(2)), stretch })
    }
    return marks
  })
}
