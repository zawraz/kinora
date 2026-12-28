import { describe, expect, it } from 'vitest'
import type { Part } from '../../convex/model/endurance'
import { draftOf, emptyDraft, partOf, sameLastTime, withPart } from './partDrafts'

const INTERVALS: Part = {
  role: 'main',
  level: 'threshold',
  seconds: 360,
  pulse: { from: 164, to: 170 },
  intervals: { count: 5, restSeconds: 120, rest: 'jog' },
}
const WARM_UP: Part = { role: 'warmUp', level: 'easy', seconds: 600 }

describe('a part being filled in', () => {
  it('comes back as it was', () => {
    for (const part of [INTERVALS, WARM_UP]) expect(partOf(draftOf(part, 1))).toEqual(part)
  })

  it('is nothing to save until every number it needs is there', () => {
    expect(partOf(emptyDraft(1, 'main'))).toBeNull()
    expect(partOf({ ...emptyDraft(1, 'main'), steadySeconds: 1200 })).toEqual({ role: 'main', level: 'easy', seconds: 1200 })
    const intervals = draftOf(INTERVALS, 1)
    for (const missing of [{ count: null }, { restSeconds: null }, { from: null }, { to: null }, { from: 171 }]) {
      expect(partOf({ ...intervals, ...missing })).toBeNull()
    }
    // What the other shape has is no part of it.
    expect(partOf({ ...intervals, isIntervals: false })).toBeNull()
  })

  it('goes to its place, and finds the one like it from last time', () => {
    const main = emptyDraft(1, 'main', true)
    const coolDown = emptyDraft(2, 'coolDown')
    const second = emptyDraft(3, 'main', true)
    const drafts = withPart(withPart(withPart([main], coolDown), second), emptyDraft(4, 'warmUp'))
    expect(drafts.map(({ key }) => key)).toEqual([4, 1, 3, 2])
    expect(sameLastTime(drafts, main, [WARM_UP, INTERVALS])).toBe(INTERVALS)
    expect(sameLastTime(drafts, second, [WARM_UP, INTERVALS])).toBeUndefined()
    expect(sameLastTime(drafts, { ...main, isIntervals: false }, [INTERVALS])).toBeUndefined()
  })
})
