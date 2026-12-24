import { dayTime } from './dates'

/** One entry on a graph over time. */
export type TrendPoint = { day: string; value: number }
/** A line across a graph with its name beside it. */
export type TrendLevel = { value: number; label: string }

/** The most lines that have room for their names. */
const MAX_LEVELS = 5

/** The round numbers for a graph's lines, lowest first: at least three, `step` apart or a multiple of it. None without values. */
export function levelsAround(values: number[], step: number): number[] {
  if (values.length === 0) return []
  for (let size = step; ; size *= 2) {
    const first = Math.floor(Math.min(...values) / size)
    const last = Math.max(Math.ceil(Math.max(...values) / size), first + 2)
    if (last - first < MAX_LEVELS) return Array.from({ length: last - first + 1 }, (_, index) => (first + index) * size)
  }
}

/**
 * The points in per cent of the width and the height, and which of them go on from the one before.
 * Entries that come `every` so many days break the line where one is missing; without it they are
 * irregular and nothing is missing.
 */
export function placeTrend(points: TrendPoint[], levels: TrendLevel[], every?: number) {
  const values = levels.map(({ value }) => value)
  const [low, high] = [Math.min(...values), Math.max(...values)]
  const times = points.map(({ day }) => dayTime(day))
  const [start, end] = [times[0]!, times.at(-1)!]
  const topOf = (value: number) => (100 * (high - value)) / (high - low)
  return {
    topOf,
    marks: points.map(({ value }, index) => ({
      left: end === start ? 50 : (100 * (times[index]! - start)) / (end - start),
      top: topOf(value),
      isJoined: index > 0 && (every === undefined || times[index]! - times[index - 1]! <= every * DAY_MS),
    })),
  }
}
const DAY_MS = 24 * 60 * 60 * 1000
