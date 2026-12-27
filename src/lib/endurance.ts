import { ConvexError } from 'convex/values'
import type { TFunction } from 'i18next'
import { effortsOf, type Done, type Effort, type EffortDone, type Level, type Part, type Paces } from '../../convex/model/endurance'
import type { LevelTests, Quantity } from '../../convex/model/tests'
import type { Language } from '../i18n'
import type { Training } from './progress'

export type Endurance = NonNullable<Training['endurance']>
export type EnduranceDone = NonNullable<Endurance['done']>

/** The colour of each level, the same as on the body map: the harder, the darker. */
export const LEVEL_COLORS: Record<Level, string> = { easy: 'bg-map-1', threshold: 'bg-map-2', mas: 'bg-map-3' }

/** "6 min", "1:30 min" or "45 s". */
export function formatTime(seconds: number): string {
  if (seconds < 60) return `${seconds} s`
  return seconds % 60 === 0 ? `${seconds / 60} min` : `${formatClock(seconds)} min`
}

/** Minutes and seconds, "1:05"; also past an hour, as trainings are planned in minutes. */
export const formatClock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

/** "9.2 km"; a part, which is short, to 10 metres: "1.60 km". */
export const formatDistance = (meters: number, language: Language, isPart = false) => {
  const digits = isPart ? 2 : 1
  const format = new Intl.NumberFormat(language, { minimumFractionDigits: digits, maximumFractionDigits: digits })
  return `${format.format(meters / 1000)} km`
}

/** "5:14 /km", from seconds for a kilometre. */
export const formatPace = (pace: number) => `${formatClock(Math.round(pace))} /km`

/** "164–170 bpm", or one number when they are the same. */
export const formatPulse = ({ from, to }: { from: number; to: number }, t: TFunction) =>
  t('endurance.bpm', { number: from === to ? from : `${from}–${to}` })

/** How much there is of a part: "10 min", or "5 × 6 min" of intervals. */
export const amountOf = ({ seconds, intervals }: Pick<Part, 'seconds' | 'intervals'>) =>
  intervals ? `${intervals.count} × ${formatTime(seconds)}` : formatTime(seconds)

export const mainParts = <Each extends Pick<Part, 'role'>>(parts: Each[]) => parts.filter(({ role }) => role === 'main')

/** What a training is about, in a few words: "5 × 6 min at threshold". */
export const headlineOf = (parts: Part[], t: TFunction) =>
  mainParts(parts)
    .map((part) => t(`endurance.at.${part.level}`, { what: amountOf(part) }))
    .join(' + ')

/** All the parts in words, for the drawing of them. */
export const partsInWords = (parts: Part[], t: TFunction) =>
  parts.map((part) => t(`endurance.at.${part.level}`, { what: amountOf(part) })).join(', ')

/** What a part is called: "Warm-up", "Intervals". */
export const partName = ({ role, intervals }: Pick<Part, 'role' | 'intervals'>, t: TFunction) =>
  t(`endurance.roles.${role !== 'main' ? role : intervals ? 'intervals' : 'steady'}`)

/** What a single effort is called: "Warm-up", "Interval 2 of 5". */
export const effortName = ({ role, interval }: Effort, t: TFunction) =>
  interval ? t('endurance.interval', { number: interval.number, all: interval.count }) : partName({ role }, t)

const PULSE_AT: Record<Level, number> = { easy: 140, threshold: 165, mas: 180 }
/** Seconds for a kilometre, for someone nothing is known about yet. */
const USUAL_PACE = 360
/** What a test measures, in its base units, where nothing else says what to expect; `minutes` is a time shown in them. */
const USUAL: Record<Quantity | 'minutes', number> = { distance: 100, time: 60, minutes: 1800, weight: 200, reps: 10, pulse: 140, speed: 100 }

/**
 * Where a ruler rests while it is empty: at the last time, and without one at what is most likely, so
 * that nobody has to drag it far. That is what the coach asked for, else what the client's latest test of
 * the level says, else what is usual. What a test measures (`measured`) has only the last time and that.
 */
export function restingAt(
  about: { last: number | undefined } & (
    | { what: 'pulse'; level: Level; planned?: Part['pulse']; tests?: LevelTests }
    | { what: 'seconds'; planned: number }
    | { what: 'measured'; quantity: Quantity | 'minutes' }
    | { what: 'meters'; efforts: Pick<Effort, 'level' | 'seconds'>[]; paces: Paces; step: number }
  ),
): number {
  if (about.last !== undefined) return about.last
  if (about.what === 'pulse') {
    if (about.planned) return Math.round((about.planned.from + about.planned.to) / 2)
    return about.tests?.[about.level]?.pulse ?? PULSE_AT[about.level]
  }
  if (about.what === 'seconds') return about.planned
  if (about.what === 'measured') return USUAL[about.quantity]
  const meters = about.efforts.reduce((sum, { level, seconds }) => sum + (seconds * 1000) / (about.paces[level] ?? USUAL_PACE), 0)
  return Math.round(meters / about.step) * about.step
}

/** What was done of the same effort the last time, when that had one at the same place in the same kind of part. */
export function sameEffort(last: Pick<Done, 'planned' | 'parts'> | null, planned: Part[], place: number): EffortDone | null {
  const effort = effortsOf(planned)[place]
  if (!last?.parts || !effort) return null
  const isLike = (each: Effort) =>
    each.role === effort.role && each.level === effort.level && each.interval?.number === effort.interval?.number
  const nth = effortsOf(planned).slice(0, place).filter(isLike).length
  const places = effortsOf(last.planned).flatMap((each, index) => (isLike(each) ? [index] : []))
  return last.parts[places[nth] ?? -1] ?? null
}

/** Whether the server refused a result. The rulers let through nothing else it would: only their sum can be too long. */
export const isTooFar = (error: unknown) => error instanceof ConvexError && error.data?.code === 'INVALID_RESULT'

/** The hardest level of the main parts: what the training is for. */
export function mainLevel(parts: Pick<Part, 'role' | 'level'>[]): Level {
  const levels = mainParts(parts).map(({ level }) => level)
  return levels.includes('mas') ? 'mas' : levels.includes('threshold') ? 'threshold' : 'easy'
}

/** How long is spent at a level, without the rests. */
export const secondsAt = (parts: Part[], level: Level) =>
  effortsOf(parts).reduce((sum, effort) => sum + (effort.level === level ? effort.seconds : 0), 0)

/** The pulse range of what the training is for, when the coach gave one. */
export const mainPulse = (parts: Part[]) => mainParts(parts).find(({ pulse, level }) => pulse && level === mainLevel(parts))?.pulse
