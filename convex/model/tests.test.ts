import { describe, expect, it } from 'vitest'
import { BUILT_IN, changeSince, checkNumbers, limitsOf, numberOf, pacesWith, shownIn, type TestShape } from './tests'

const { talk, threshold, mas } = BUILT_IN

describe('what a result says', () => {
  it('is worked out from the set time and the distance, or from the speed', () => {
    expect([1420, 1360, 1340, 1290].map((distance) => numberOf(mas, { distance }, 'speed'))).toEqual([170, 163, 161, 155])
    expect(numberOf(threshold, { pulse: 168, distance: 6316 }, 'pace')).toBe(285)
    expect(numberOf(mas, { distance: 1420 }, 'pace')).toBe(211)
    expect(numberOf(talk, { pulse: 148, speed: 105 }, 'pace')).toBe(343)
    // From a time that was measured, when none is set.
    expect(numberOf({}, { distance: 1000, time: 300 }, 'pace')).toBe(300)
    expect(numberOf({}, { distance: 1000 }, 'pace')).toBeNull()
    expect(numberOf(mas, { distance: 1420 }, 'pulse')).toBeNull()
  })

  it('leaves out the distance that only gave the pace', () => {
    expect([talk, threshold, mas].map(shownIn)).toEqual([['pulse', 'speed'], ['pulse', 'pace'], ['distance', 'speed']])
  })
})

describe('better or worse', () => {
  it('goes by the number that decides, whichever way is better', () => {
    expect(changeSince(talk, { pulse: 150, speed: 105 }, { pulse: 140, speed: 100 })).toEqual({ is: 'better', by: 5 })
    expect(changeSince(mas, { distance: 1360 }, { distance: 1420 })).toEqual({ is: 'worse', by: 60 })
    expect(changeSince(threshold, { pulse: 168, distance: 6316 }, { pulse: 168, distance: 6143 })).toEqual({ is: 'better', by: 8 })
    expect(changeSince(threshold, { pulse: 168, distance: 6143 }, { pulse: 168, distance: 6316 })).toEqual({ is: 'worse', by: 8 })
  })

  it('is the same when the numbers shown are', () => {
    expect(changeSince(talk, { pulse: 150, speed: 105 }, { pulse: 140, speed: 105 })).toEqual({ is: 'same', by: 0 })
    expect(changeSince(threshold, { pulse: 168, distance: 6316 }, { pulse: 168, distance: 6317 })?.is).toBe('same')
  })

  it('is unknown without that number', () => {
    const shape: TestShape = { measures: [{ what: 'reps' }], decides: { what: 'reps' } }
    expect(changeSince(shape, { reps: 5 }, { weight: 100 })).toBeNull()
  })
})

describe('the numbers of a result', () => {
  it('are all that the test measures, and nothing else', () => {
    expect(checkNumbers(talk, { pulse: 148, speed: 105 })).toEqual({ pulse: 148, speed: 105 })
    for (const wrong of [{ pulse: 148 }, { speed: 105 }, {}, { pulse: 148, speed: 105, distance: 100 }]) {
      expect(() => checkNumbers(talk, wrong)).toThrow('INVALID_RESULT')
    }
  })

  it('can be true, and are whole', () => {
    for (const wrong of [{ pulse: 39, speed: 105 }, { pulse: 241, speed: 105 }, { pulse: 148, speed: 9 }, { pulse: 148, speed: 601 }, { pulse: 148, speed: 10.5 }, { pulse: NaN, speed: 105 }]) {
      expect(() => checkNumbers(talk, wrong)).toThrow('INVALID_RESULT')
    }
    // Five minutes are to the nearest 10 m, and no faster than anyone goes.
    expect(limitsOf(mas, 'distance')).toEqual({ min: 90, max: 5000 })
    for (const distance of [1425, 80, 5010]) expect(() => checkNumbers(mas, { distance })).toThrow('INVALID_RESULT')
    expect(checkNumbers(threshold, { pulse: 168, distance: 6316 })).toBeTruthy()
    expect(() => checkNumbers(threshold, { pulse: 168, distance: 63 })).toThrow('INVALID_RESULT')
  })
})

it('the pace of a test goes before the one of a training', () => {
  const tests = { easy: { test: 'talk' as const, date: '2027-01-09', pulse: 148, pace: 343 } }
  expect(pacesWith(tests, { easy: 400, mas: 220 })).toEqual({ easy: 343, mas: 220 })
  expect(pacesWith({}, {})).toEqual({})
})
