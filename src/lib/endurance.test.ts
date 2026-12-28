import { describe, expect, it } from 'vitest'
import type { Part } from '../../convex/model/endurance'
import { t } from '../test/t'
import i18n from '../i18n'
import { amountOf, formatClock, formatDistance, formatPace, formatPulse, formatTime, headlineOf, mainLevel, restingAt, sameEffort, secondsAt } from './endurance'

const INTERVALS: Part = { role: 'main', level: 'threshold', seconds: 360, intervals: { count: 5, restSeconds: 120, rest: 'walk' } }
const PARTS: Part[] = [{ role: 'warmUp', level: 'easy', seconds: 600 }, INTERVALS]

describe('endurance in words', () => {
  it('writes times, distances, paces and pulses', () => {
    expect([45, 60, 90, 5400].map(formatTime)).toEqual(['45 s', '1 min', '1:30 min', '90 min'])
    expect(formatClock(3725)).toBe('62:05')
    expect(formatPace(284.6)).toBe('4:45 /km')
    // Never "4:60".
    expect(formatPace(299.7)).toBe('5:00 /km')
    expect([formatDistance(9000, 'en'), formatDistance(9240, 'pl'), formatDistance(1600, 'en', true)]).toEqual(['9.0 km', '9,2 km', '1.60 km'])
    expect(formatPulse({ from: 164, to: 170 }, t)).toBe('164–170 bpm')
    expect(formatPulse({ from: 140, to: 140 }, t)).toBe('140 bpm')
  })

  it('names a training by its main parts, in both languages', () => {
    expect(amountOf(INTERVALS)).toBe('5 × 6 min')
    expect(headlineOf(PARTS, i18n.getFixedT('en'))).toBe('5 × 6 min at threshold')
    expect(headlineOf(PARTS, i18n.getFixedT('pl'))).toBe('5 × 6 min na progu')
    expect(headlineOf([INTERVALS, { role: 'main', level: 'easy', seconds: 1200 }], i18n.getFixedT('en'))).toBe('5 × 6 min at threshold + 20 min easy')
    expect(mainLevel(PARTS)).toBe('threshold')
    expect(secondsAt(PARTS, 'threshold')).toBe(1800)
  })
})

describe('the same effort of the last time', () => {
  it('is the one at the same place of the same kind of part', () => {
    const parts = [600, 361, 362, 363, 364, 365].map((seconds) => ({ seconds }))
    const last = { planned: PARTS, parts }
    expect(sameEffort(last, PARTS, 0)).toEqual({ seconds: 600 })
    expect(sameEffort(last, [INTERVALS], 1)).toEqual({ seconds: 362 })
    expect(sameEffort(last, [{ ...INTERVALS, level: 'mas' }], 0)).toBeNull()
    expect(sameEffort(last, [{ ...INTERVALS, intervals: { count: 8, restSeconds: 60, rest: 'jog' } }], 7)).toBeNull()
    expect(sameEffort({ planned: PARTS }, PARTS, 0)).toBeNull()
    expect(sameEffort(null, PARTS, 0)).toBeNull()
  })
})

describe('where an empty ruler rests', () => {
  it('is the last time', () => {
    expect(restingAt({ what: 'pulse', level: 'easy', last: 151, planned: { from: 130, to: 140 } })).toBe(151)
    expect(restingAt({ what: 'seconds', last: 1500, planned: 1200 })).toBe(1500)
    expect(restingAt({ what: 'meters', last: 5000, efforts: [], paces: {}, step: 100 })).toBe(5000)
  })

  it('is what is planned or usual the first time', () => {
    expect((['easy', 'threshold', 'mas'] as const).map((level) => restingAt({ what: 'pulse', level, last: undefined }))).toEqual([140, 165, 180])
    expect(restingAt({ what: 'pulse', level: 'easy', last: undefined, planned: { from: 150, to: 155 } })).toBe(153)
    // A test says it for its own level, unless the coach asked for something else.
    const tests = { easy: { test: 'talk' as const, date: '2027-01-09', pulse: 148, pace: 343 }, mas: { test: 'mas' as const, date: '2027-01-09', pace: 211 } }
    expect((['easy', 'threshold', 'mas'] as const).map((level) => restingAt({ what: 'pulse', level, last: undefined, tests }))).toEqual([148, 165, 180])
    expect(restingAt({ what: 'pulse', level: 'easy', last: undefined, planned: { from: 150, to: 155 }, tests })).toBe(153)
    expect(restingAt({ what: 'pulse', level: 'easy', last: 151, tests })).toBe(151)
    expect(restingAt({ what: 'seconds', last: undefined, planned: 1200 })).toBe(1200)
    const efforts = [{ level: 'easy' as const, seconds: 600 }, { level: 'threshold' as const, seconds: 360 }]
    expect(restingAt({ what: 'meters', last: undefined, efforts, paces: { threshold: 300 }, step: 100 })).toBe(2900)
  })
})
