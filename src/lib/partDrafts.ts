import type { Level, Part, RestKind } from '../../convex/model/endurance'

/** A part while the coach fills it in: a number is null until it is set. */
export type PartDraft = {
  key: number
  role: Part['role']
  level: Level
  isIntervals: boolean
  /** Kept apart, so that trying the other shape of a part loses nothing. */
  steadySeconds: number | null
  intervalSeconds: number | null
  from: number | null
  to: number | null
  count: number | null
  restSeconds: number | null
  rest: RestKind
}

export const emptyDraft = (key: number, role: Part['role'], isIntervals = false): PartDraft => ({
  key,
  role,
  level: isIntervals ? 'threshold' : 'easy',
  isIntervals,
  steadySeconds: null,
  intervalSeconds: null,
  from: null,
  to: null,
  count: null,
  restSeconds: null,
  rest: 'walk',
})

export const draftOf = ({ role, level, seconds, pulse, intervals }: Part, key: number): PartDraft => ({
  ...emptyDraft(key, role, !!intervals),
  level,
  ...(intervals ? { intervalSeconds: seconds, ...intervals } : { steadySeconds: seconds }),
  from: pulse?.from ?? null,
  to: pulse?.to ?? null,
})

export const secondsOf = ({ isIntervals, steadySeconds, intervalSeconds }: PartDraft) =>
  isIntervals ? intervalSeconds : steadySeconds

/** Whether the pulse range ends below its start. */
export const isPulseWrong = ({ from, to }: PartDraft) => from !== null && to !== null && from > to

/** The part as it is stored; null while something in it is missing or wrong. */
export function partOf(draft: PartDraft): Part | null {
  const { role, level, isIntervals, from, to, count, restSeconds, rest } = draft
  const seconds = secondsOf(draft)
  if (seconds === null || (from === null) !== (to === null) || isPulseWrong(draft)) return null
  if (isIntervals && (count === null || restSeconds === null)) return null
  return {
    role,
    level,
    seconds,
    ...(from !== null && to !== null && { pulse: { from, to } }),
    ...(isIntervals && { intervals: { count: count!, restSeconds: restSeconds!, rest } }),
  }
}

/** The part of the last time that a draft is most like: of the same role and shape, in the same place among those. */
export function sameLastTime(drafts: PartDraft[], draft: PartDraft, last: Part[] | undefined): Part | undefined {
  const isLike = (each: Pick<PartDraft, 'role' | 'isIntervals'>) => each.role === draft.role && each.isIntervals === draft.isIntervals
  const place = drafts.filter(isLike).findIndex(({ key }) => key === draft.key)
  return last?.filter(({ role, intervals }) => isLike({ role, isIntervals: !!intervals }))[place]
}

/** Puts a new part where it belongs: the warm-up first, the cool-down last, and others before that. */
export function withPart(drafts: PartDraft[], added: PartDraft): PartDraft[] {
  if (added.role === 'warmUp') return [added, ...drafts]
  const end = added.role === 'main' && drafts.at(-1)?.role === 'coolDown' ? drafts.length - 1 : drafts.length
  return [...drafts.slice(0, end), added, ...drafts.slice(end)]
}
