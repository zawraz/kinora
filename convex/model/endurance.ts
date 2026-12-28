import { ConvexError, v, type Infer } from 'convex/values'

// Endurance: what a coach plans, as parts of one training, and what a client did of it. Everything is
// whole: seconds, metres and heartbeats a minute. The pace is never stored, always worked out.

/** How hard it is. `mas` is maximal aerobic speed. Each has a test of its own to measure it. */
export const vLevel = v.union(v.literal('easy'), v.literal('threshold'), v.literal('mas'))
export type Level = Infer<typeof vLevel>
export const LEVELS: readonly Level[] = vLevel.members.map((member) => member.value)

/** What someone does while they rest between intervals. */
export const vRestKind = v.union(v.literal('walk'), v.literal('jog'))
export type RestKind = Infer<typeof vRestKind>

/** One part of an endurance training: a steady effort, or with `intervals` one that is repeated. */
export const vPart = v.object({
  /** A warm-up is always the first one, and a cool-down the last. */
  role: v.union(v.literal('warmUp'), v.literal('main'), v.literal('coolDown')),
  level: vLevel,
  /** How long it is; of intervals, each of them. */
  seconds: v.number(),
  /** Missing when the coach gave none. */
  pulse: v.optional(v.object({ from: v.number(), to: v.number() })),
  /** Only in a main part. The rest is between them, so there is one fewer. */
  intervals: v.optional(v.object({ count: v.number(), restSeconds: v.number(), rest: vRestKind })),
})
export type Part = Infer<typeof vPart>

/** What was done of one effort with the timer. */
export const vEffortDone = v.object({
  seconds: v.number(),
  /** The break after it, until the next one began; missing after the last. */
  restSeconds: v.optional(v.number()),
  meters: v.optional(v.number()),
  pulse: v.optional(v.number()),
})
export type EffortDone = Infer<typeof vEffortDone>

/** What a client did. All of it is optional: marking a training as done takes one tap. */
export const vDone = v.object({
  /** The parts as they were planned when it was done; the coach may change them later. */
  planned: v.array(vPart),
  meters: v.optional(v.number()),
  /** With the rests. */
  seconds: v.optional(v.number()),
  /** The average. */
  pulse: v.optional(v.number()),
  /** With the timer: one for each of `effortsOf(planned)`, null for those left out. The totals are theirs. */
  parts: v.optional(v.array(v.union(vEffortDone, v.null()))),
})
export type Done = Infer<typeof vDone>

export const MAX_PARTS = 8
export const MAX_INTERVALS = 50
/** In a whole training: each has its own place in the result. */
export const MAX_EFFORTS = 60
export const MIN_SECONDS = 5
export const MAX_PART_SECONDS = 6 * 60 * 60
export const MAX_REST_SECONDS = 60 * 60
/** Of a whole training, planned or done. */
export const MAX_TOTAL_SECONDS = 24 * 60 * 60
/** How much longer than planned a break can get and still count: after that the phone was forgotten. */
export const MAX_OVERRUN_SECONDS = 10 * 60
export const MIN_PULSE = 40
export const MAX_PULSE = 240
export const MAX_METERS = 200_000

const isWhole = (value: number, min: number, max: number) => Number.isInteger(value) && value >= min && value <= max

/** One stretch without a stop: a part, or a single interval of it. */
export type Effort = Pick<Part, 'role' | 'level' | 'seconds' | 'pulse'> & {
  /** Which interval it is, from 1, and of how many; missing on a part without any. */
  interval?: { number: number; count: number }
  /** The rest planned after it. */
  rest?: { seconds: number; kind: RestKind }
}

/** The parts one after another as they are done, each interval on its own. */
export const effortsOf = (parts: Part[]): Effort[] =>
  parts.flatMap(({ intervals, ...part }) =>
    intervals
      ? Array.from({ length: intervals.count }, (_, index) => ({
          ...part,
          interval: { number: index + 1, count: intervals.count },
          ...(index + 1 < intervals.count && { rest: { seconds: intervals.restSeconds, kind: intervals.rest } }),
        }))
      : [part],
  )

/** How long a planned training takes, with the rests. */
export const plannedSeconds = (parts: Part[]) =>
  effortsOf(parts).reduce((sum, { seconds, rest }) => sum + seconds + (rest?.seconds ?? 0), 0)

/** Throws unless the parts make a training. */
export function checkParts(parts: Part[]): Part[] {
  const invalid = new ConvexError({ code: 'INVALID_PARTS' })
  if (parts.length > MAX_PARTS || !parts.some(({ role }) => role === 'main')) throw invalid
  for (const [index, { role, seconds, pulse, intervals }] of parts.entries()) {
    if (role === 'warmUp' && index !== 0) throw invalid
    if (role === 'coolDown' && index !== parts.length - 1) throw invalid
    if (!isWhole(seconds, MIN_SECONDS, MAX_PART_SECONDS)) throw invalid
    if (pulse) {
      if (!isWhole(pulse.from, MIN_PULSE, MAX_PULSE) || !isWhole(pulse.to, pulse.from, MAX_PULSE)) throw invalid
    }
    if (intervals) {
      if (role !== 'main' || !isWhole(intervals.count, 1, MAX_INTERVALS)) throw invalid
      if (!isWhole(intervals.restSeconds, MIN_SECONDS, MAX_REST_SECONDS)) throw invalid
    }
  }
  if (effortsOf(parts).length > MAX_EFFORTS || plannedSeconds(parts) > MAX_TOTAL_SECONDS) throw invalid
  return parts
}

/** The numbers of a whole training done with the timer, from its parts. */
export function totalsOf(parts: (EffortDone | null)[]): Pick<Done, 'meters' | 'seconds' | 'pulse'> {
  const done = parts.filter((part) => part !== null)
  const meters = done.reduce((sum, part) => sum + (part.meters ?? 0), 0)
  // A longer part counts for more in the average.
  const measured = done.filter(({ pulse }) => pulse !== undefined)
  const beats = measured.reduce((sum, { pulse, seconds }) => sum + pulse! * seconds, 0)
  const time = measured.reduce((sum, { seconds }) => sum + seconds, 0)
  const seconds = done.reduce((sum, part) => sum + part.seconds + (part.restSeconds ?? 0), 0)
  return {
    ...(meters > 0 && { meters }),
    ...(seconds > 0 && { seconds: Math.min(seconds, MAX_TOTAL_SECONDS) }),
    ...(time > 0 && { pulse: Math.round(beats / time) }),
  }
}

/** What to store of a result, with the totals worked out where the parts are known. Throws unless it can be true. */
export function checkDone({ planned, meters, seconds, pulse, parts }: Done): Done {
  const invalid = new ConvexError({ code: 'INVALID_RESULT' })
  checkParts(planned)
  const areRight = (done: Pick<Done, 'meters' | 'pulse'>) =>
    (done.meters === undefined || isWhole(done.meters, 1, MAX_METERS)) &&
    (done.pulse === undefined || isWhole(done.pulse, MIN_PULSE, MAX_PULSE))
  if (!parts) {
    if (!areRight({ meters, pulse }) || (seconds !== undefined && !isWhole(seconds, 1, MAX_TOTAL_SECONDS))) throw invalid
    return { planned, meters, seconds, pulse }
  }
  if (parts.length !== effortsOf(planned).length || parts.every((part) => part === null)) throw invalid
  for (const part of parts) {
    if (!part) continue
    if (!areRight(part) || !isWhole(part.seconds, 1, MAX_PART_SECONDS)) throw invalid
    if (part.restSeconds !== undefined && !isWhole(part.restSeconds, 0, MAX_REST_SECONDS + MAX_OVERRUN_SECONDS)) throw invalid
  }
  const totals = totalsOf(parts)
  if (!areRight(totals)) throw invalid
  return { planned, ...totals, parts }
}

/** Seconds for a kilometre; null without a distance or a time. */
export const paceOf = ({ meters, seconds }: { meters?: number; seconds?: number }) =>
  meters && seconds ? (seconds * 1000) / meters : null

/** The pace over the efforts that have a distance. */
function paceOver(efforts: (EffortDone | null | undefined)[]) {
  const run = efforts.filter((each) => each?.meters)
  const sum = (key: 'meters' | 'seconds') => run.reduce((total, each) => total + (each![key] ?? 0), 0)
  return paceOf({ meters: sum('meters'), seconds: sum('seconds') })
}

/** The pace of a whole training: without the rests where the timer told them apart. */
export const paceOfDone = (done: Pick<Done, 'meters' | 'seconds' | 'parts'>) =>
  done.parts ? paceOver(done.parts) : paceOf(done)

/** The pace of a training at one level; null when its numbers don't tell. */
export function paceAt(done: Done, level: Level): number | null {
  const efforts = effortsOf(done.planned)
  if (done.parts) return paceOver(done.parts.filter((_, place) => efforts[place]?.level === level))
  // Only totals: they are about one level when all of the training is, without a rest.
  return efforts.every((effort) => effort.level === level && !effort.rest) ? paceOf(done) : null
}

/** The latest pace at each level, given the newest results first; missing where there is none. */
export const vPaces = v.object({
  easy: v.optional(v.number()),
  threshold: v.optional(v.number()),
  mas: v.optional(v.number()),
})
export type Paces = Infer<typeof vPaces>

export function latestPaces(newestFirst: Done[]): Paces {
  const paces: Paces = {}
  for (const level of LEVELS) {
    for (const done of newestFirst) {
      const pace = paceAt(done, level)
      if (pace === null) continue
      paces[level] = pace
      break
    }
  }
  return paces
}
