import { describe, expect, it } from 'vitest'
import {
  checkDone,
  checkParts,
  effortsOf,
  latestPaces,
  MAX_INTERVALS,
  MAX_METERS,
  MAX_PART_SECONDS,
  MAX_PARTS,
  MAX_PULSE,
  MAX_REST_SECONDS,
  MIN_PULSE,
  MIN_SECONDS,
  paceAt,
  paceOfDone,
  plannedSeconds,
  totalsOf,
  type Part,
} from './endurance'

const WARM_UP: Part = { role: 'warmUp', level: 'easy', seconds: 600 }
const COOL_DOWN: Part = { role: 'coolDown', level: 'easy', seconds: 480 }
const INTERVALS: Part = {
  role: 'main',
  level: 'threshold',
  seconds: 360,
  pulse: { from: 164, to: 170 },
  intervals: { count: 5, restSeconds: 120, rest: 'walk' },
}
const STEADY: Part = { role: 'main', level: 'easy', seconds: 1200 }
const PARTS = [WARM_UP, INTERVALS, COOL_DOWN]

describe('the parts of a training', () => {
  it('are done one after another, with a rest between the intervals and none after the last', () => {
    const efforts = effortsOf(PARTS)
    expect(efforts).toHaveLength(7)
    expect(efforts[0]).toEqual(WARM_UP)
    expect(efforts[1]).toMatchObject({ interval: { number: 1, count: 5 }, rest: { seconds: 120, kind: 'walk' } })
    expect(efforts[5]).toMatchObject({ interval: { number: 5, count: 5 } })
    expect(efforts[5]!.rest).toBeUndefined()
    expect(plannedSeconds(PARTS)).toBe(600 + 5 * 360 + 4 * 120 + 480)
  })

  it('are taken when they can be done', () => {
    expect(checkParts(PARTS)).toEqual(PARTS)
    expect(checkParts([STEADY])).toEqual([STEADY])
    expect(checkParts([{ ...STEADY, pulse: { from: 140, to: 140 } }])).toHaveLength(1)
  })

  const main = (fields: Partial<Part>) => [{ ...STEADY, ...fields }]
  const intervals = (fields: Partial<NonNullable<Part['intervals']>>) => [
    { ...INTERVALS, intervals: { ...INTERVALS.intervals!, ...fields } },
  ]
  it.each<[string, Part[]]>([
    ['nothing', []],
    ['no main part', [WARM_UP, COOL_DOWN]],
    ['too many parts', Array(MAX_PARTS + 1).fill(STEADY)],
    ['a warm-up that is not first', [STEADY, WARM_UP]],
    ['a cool-down that is not last', [COOL_DOWN, STEADY]],
    ['too short a part', main({ seconds: MIN_SECONDS - 1 })],
    ['too long a part', main({ seconds: MAX_PART_SECONDS + 1 })],
    ['a part of a second', main({ seconds: 90.5 })],
    ['a pulse too low', main({ pulse: { from: MIN_PULSE - 1, to: 120 } })],
    ['a pulse too high', main({ pulse: { from: 150, to: MAX_PULSE + 1 } })],
    ['a pulse the wrong way round', main({ pulse: { from: 150, to: 149 } })],
    ['no intervals', intervals({ count: 0 })],
    ['too many intervals', intervals({ count: MAX_INTERVALS + 1 })],
    ['too short a rest', intervals({ restSeconds: MIN_SECONDS - 1 })],
    ['too long a rest', intervals({ restSeconds: MAX_REST_SECONDS + 1 })],
    ['intervals in a warm-up', [{ ...INTERVALS, role: 'warmUp' }, STEADY]],
    ['too many efforts in all', [...intervals({ count: 40 }), ...intervals({ count: 40 })]],
    ['more than a day', Array(5).fill({ ...STEADY, seconds: MAX_PART_SECONDS })],
  ])('are refused with %s', (_, parts) => {
    expect(() => checkParts(parts)).toThrow('INVALID_PARTS')
  })
})

describe('what was done', () => {
  it('may be nothing but the fact, or totals', () => {
    expect(checkDone({ planned: PARTS })).toEqual({ planned: PARTS })
    expect(checkDone({ planned: PARTS, meters: 9000, seconds: 2880, pulse: 161 })).toMatchObject({ meters: 9000 })
  })

  it.each([
    ['no distance', { meters: 0 }],
    ['too far', { meters: MAX_METERS + 1 }],
    ['a part of a metre', { meters: 10.5 }],
    ['no time', { seconds: 0 }],
    ['too long', { seconds: 24 * 3600 + 1 }],
    ['too low a pulse', { pulse: MIN_PULSE - 1 }],
    ['too high a pulse', { pulse: MAX_PULSE + 1 }],
    ['parts that don’t match the plan', { parts: [{ seconds: 600 }] }],
    ['only parts left out', { parts: Array(7).fill(null) }],
    ['a part without time', { parts: [{ seconds: 0 }, ...Array(6).fill(null)] }],
    ['too long a rest', { parts: [{ seconds: 60, restSeconds: 5000 }, ...Array(6).fill(null)] }],
    ['a wrong pulse in a part', { parts: [{ seconds: 60, pulse: 10 }, ...Array(6).fill(null)] }],
  ])('is refused with %s', (_, fields) => {
    expect(() => checkDone({ planned: PARTS, ...fields })).toThrow('INVALID_RESULT')
  })

  it('gets its totals from the parts, whatever totals are sent', () => {
    const parts = [{ seconds: 600, meters: 1500, pulse: 130 }, { seconds: 300, restSeconds: 130, meters: 1000, pulse: 160 }, ...Array(5).fill(null)]
    expect(checkDone({ planned: PARTS, meters: 1, parts })).toMatchObject({ meters: 2500, seconds: 1030, pulse: 140 })
    expect(totalsOf([{ seconds: 600 }, null])).toEqual({ seconds: 600 })
  })

  it('has a pace without the rests, over the parts with a distance', () => {
    const parts = [{ seconds: 600 }, { seconds: 300, restSeconds: 120, meters: 1000 }, { seconds: 330, meters: 1000 }]
    expect(paceOfDone({ meters: 2000, seconds: 1350, parts })).toBe(315)
    expect(paceOfDone({ meters: 9000, seconds: 2880 })).toBe(320)
    expect(paceOfDone({ meters: 9000 })).toBeNull()
  })

  it('tells a pace at a level only where its numbers are about that level', () => {
    const parts = [{ seconds: 600, meters: 1500 }, { seconds: 360, meters: 1200 }, ...Array(5).fill(null)]
    expect(paceAt({ planned: PARTS, parts }, 'threshold')).toBe(300)
    expect(paceAt({ planned: PARTS, parts }, 'easy')).toBe(400)
    expect(paceAt({ planned: PARTS, parts }, 'mas')).toBeNull()
    expect(paceAt({ planned: PARTS, meters: 9000, seconds: 2880 }, 'threshold')).toBeNull()
    expect(paceAt({ planned: [STEADY], meters: 3000, seconds: 1200 }, 'easy')).toBe(400)
    expect(latestPaces([{ planned: [STEADY] }, { planned: [STEADY], meters: 3000, seconds: 1200 }, { planned: PARTS, parts }])).toEqual({
      easy: 400,
      threshold: 300,
    })
  })
})
