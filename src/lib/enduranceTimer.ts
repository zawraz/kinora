import {
  checkParts,
  effortsOf,
  MAX_OVERRUN_SECONDS,
  totalsOf,
  type Done,
  type EffortDone,
  type Part,
} from '../../convex/model/endurance'
import type { Sound } from './timerSounds'

// The live timer, as plain functions with the time passed in. Nothing in it ticks: it is made of the
// moments when something happened, so it is right again after any time in the background or closed.

const VERSION = 1
/** Until this long after a tap another one is the same tap: the next buttons stand in the same place. */
const SLIP_MS = 500

/** An endurance training being done. Moments are in milliseconds, as from `Date.now()`. */
export type Run = {
  version: typeof VERSION
  /** The step of the plan and the day it is for, as they were when it began. */
  step: string
  date: string
  /** Kept along, as the coach may change or remove the training meanwhile. */
  name: string
  isSection: boolean
  planned: Part[]
  /** Which of `effortsOf(planned)` is on, or was the last one. */
  place: number
  /** When it began; later by as much as its finished pauses took. */
  startedAt: number
  /** When the pause that is on began. */
  pausedAt: number | null
  /** When it ended; null while it is on. */
  endedAt: number | null
  /** What was done of each effort; null for those not done. */
  parts: (EffortDone | null)[]
  /** The client is at the end, with all the parts. */
  isClosed: boolean
}

export type Phase = 'running' | 'paused' | 'between' | 'over'

const effortAt = (run: Run) => effortsOf(run.planned)[run.place]
const isLast = (run: Run) => run.place === run.parts.length - 1

export function startRun(about: Pick<Run, 'planned' | 'step' | 'date' | 'name' | 'isSection'>, now: number): Run {
  return {
    ...about,
    version: VERSION,
    place: 0,
    startedAt: now,
    pausedAt: null,
    endedAt: null,
    parts: effortsOf(about.planned).map(() => null),
    isClosed: false,
  }
}

/** How long the effort that is on has been going, without the pauses. */
const elapsed = (run: Run, now: number) => Math.max(0, (run.pausedAt ?? now) - run.startedAt)
/** Whether a tap is still the one of that moment. Not when the phone's clock has gone back since. */
const isSlip = (since: number, now: number) => now >= since && now - since < SLIP_MS

const ended = (run: Run, endedAt: number, seconds: number): Run => ({
  ...run,
  pausedAt: null,
  endedAt,
  parts: run.parts.map((part, place) => (place === run.place ? { seconds } : part)),
})

/** The run as it is by now: an effort whose time is up ended then, even if nobody was looking. */
export function settle(run: Run, now: number): Run {
  if (run.endedAt !== null || run.pausedAt !== null) return run
  const { seconds } = effortAt(run)
  return elapsed(run, now) < seconds * 1000 ? run : ended(run, run.startedAt + seconds * 1000, seconds)
}

export function phaseOf(before: Run, now: number): Phase {
  const run = settle(before, now)
  if (run.isClosed) return 'over'
  if (run.endedAt !== null) return 'between'
  return run.pausedAt !== null ? 'paused' : 'running'
}

/** Whole seconds left of the effort that is on, counting the one that has begun. */
export const leftOf = (run: Run, now: number) => Math.max(0, Math.ceil(effortAt(run).seconds - elapsed(run, now) / 1000))

/** Whole seconds left of the rest after the effort; 0 once it is over, null when there is none. */
export function restLeftOf(before: Run, now: number): number | null {
  const run = settle(before, now)
  const { rest } = effortAt(run)
  if (!rest || run.endedAt === null) return null
  return Math.min(rest.seconds, Math.max(0, Math.ceil(rest.seconds - (now - run.endedAt) / 1000)))
}

/** A start or an end seen only this much later is over: nobody was there, and it has no sound any more. */
const LATE_MS = 1500

/** Whether the rest is over just now, for the next part to start by itself. Not when the app was away meanwhile. */
export function isRestJustOver(before: Run, now: number): boolean {
  const run = settle(before, now)
  const { rest } = effortAt(run)
  if (!rest || run.endedAt === null || run.isClosed || isLast(run)) return false
  const since = now - run.endedAt - rest.seconds * 1000
  return since >= 0 && since < LATE_MS
}

/** What is to be heard now, and the moment it is for, so that it is heard once. Null when there is nothing. */
export function soundOf(before: Run, now: number): { at: string; sound: Sound } | null {
  const run = settle(before, now)
  const phase = phaseOf(run, now)
  const { place } = run
  const isJust = (since: number) => now - since < LATE_MS
  if (phase === 'running') {
    const left = leftOf(run, now)
    if (left <= 3) return { at: `${place}:${left}`, sound: 'beep' }
    return isJust(run.startedAt) ? { at: `${place}:start`, sound: 'start' } : null
  }
  if (phase !== 'between' || run.endedAt === null) return null
  // Ended by hand, it needs no sound.
  const { seconds } = effortAt(run)
  if (run.parts[place]?.seconds === seconds && isJust(run.endedAt)) return { at: `${place}:end`, sound: 'end' }
  const left = restLeftOf(run, now)
  if (left === null || left > 3) return null
  if (left > 0) return { at: `${place}:rest:${left}`, sound: 'beep' }
  // The same moment as the start of the next part, which comes with it.
  return isRestJustOver(run, now) ? { at: `${place + 1}:start`, sound: 'start' } : null
}

export function pause(before: Run, now: number): Run {
  const run = settle(before, now)
  if (run.endedAt !== null || run.pausedAt !== null || isSlip(run.startedAt, now)) return run
  return { ...run, startedAt: now - elapsed(run, now), pausedAt: now }
}

export function resume(run: Run, now: number): Run {
  if (run.pausedAt === null) return run
  return { ...run, startedAt: now - elapsed(run, now), pausedAt: null }
}

/** Ends the effort that is on now, with the time it got. */
export function end(before: Run, now: number): Run {
  const run = settle(before, now)
  if (run.endedAt !== null || (run.pausedAt === null && isSlip(run.startedAt, now))) return run
  return ended(run, now, Math.max(1, Math.floor(elapsed(run, now) / 1000)))
}

/** Starts the effort after the one that ended. */
export function startNext(before: Run, now: number): Run {
  const run = settle(before, now)
  if (run.endedAt === null || isLast(run) || isSlip(run.endedAt, now)) return run
  const most = (effortAt(run).rest?.seconds ?? 0) + MAX_OVERRUN_SECONDS
  const restSeconds = Math.min(most, Math.max(0, Math.round((now - run.endedAt) / 1000)))
  return {
    ...run,
    place: run.place + 1,
    startedAt: now,
    endedAt: null,
    isClosed: false,
    parts: run.parts.map((part, place) => (place === run.place && part ? { ...part, restSeconds } : part)),
  }
}

/** Sets what the client says about an effort that is done; an undefined number is taken out. */
export function addNumbers(run: Run, place: number, numbers: Partial<Pick<EffortDone, 'meters' | 'pulse'>>): Run {
  if (!run.parts[place]) return run
  const parts = run.parts.map((part, index) => {
    if (index !== place || !part) return part
    const { meters, pulse, ...rest } = { ...part, ...numbers }
    return { ...rest, ...(meters !== undefined && { meters: Math.round(meters) }), ...(pulse !== undefined && { pulse: Math.round(pulse) }) }
  })
  return { ...run, parts }
}

/** Goes to the end, after the last effort or an earlier one: those not begun are left out. */
export const close = (run: Run): Run => (run.endedAt === null ? run : { ...run, isClosed: true })

/** Back from the end, to go on with the rest of the parts. */
export const reopen = (run: Run): Run => ({ ...run, isClosed: false })

/** Whether some efforts are still to do. */
export const hasMore = (run: Run) => !isLast(run)

/** What to save. */
export const doneOf = ({ planned, parts }: Run): Done => ({ planned, ...totalsOf(parts), parts })

/** What was kept on the device; null unless all of it can be true. */
export function readRun(text: string | null): Run | null {
  if (!text) return null
  try {
    const run = JSON.parse(text) as Run
    if (run?.version !== VERSION) return null
    checkParts(run.planned)
    const { place, parts, endedAt, pausedAt } = run
    // Only that they are numbers: whether they can be true is for the server, once they can be corrected.
    const isNumbers = (part: EffortDone) =>
      isMoment(part.seconds) && [part.meters, part.pulse, part.restSeconds].every((each) => each === undefined || isMoment(each))
    const isMoment = (value: unknown) => typeof value === 'number' && Number.isFinite(value)
    const isRight =
      [run.step, run.date, run.name].every((each) => typeof each === 'string') &&
      isMoment(run.startedAt) &&
      (endedAt === null || isMoment(endedAt)) &&
      (pausedAt === null || isMoment(pausedAt)) &&
      Array.isArray(parts) &&
      parts.length === effortsOf(run.planned).length &&
      Number.isInteger(place) &&
      parts.every((part) => part === null || isNumbers(part)) &&
      parts.every((part, index) => (index < place || (index === place && endedAt !== null) ? !!part : part === null)) &&
      typeof place === 'number' &&
      place >= 0 &&
      place < parts.length &&
      (!run.isClosed || endedAt !== null)
    if (!isRight) return null
    return run
  } catch {
    return null
  }
}
