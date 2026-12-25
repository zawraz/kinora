import { describe, expect, it } from 'vitest'
import { formatRating, formatRatings, formatTarget, isTooHard, readTarget, targetIn } from './effort'

const set = (rir?: number) => ({ amount: 8, kg: 60, ...(rir !== undefined && { rir }) })

describe('a target for the effort', () => {
  it('is read in the chosen scale, and kept as reps left', () => {
    expect(readTarget('1–2', 'rir')).toEqual({ min: 1, max: 2 })
    expect(readTarget('8–9', 'rpe')).toEqual({ min: 1, max: 2 })
    expect(readTarget('2', 'rir')).toEqual(readTarget('8', 'rpe'))
    for (const text of ['1,5-2', ' 1.5 — 2 ', '2–1.5']) expect(readTarget(text, 'rir')).toEqual({ min: 1.5, max: 2 })
    expect(readTarget('10', 'rpe')).toEqual({ min: 0, max: 0 })
    expect(readTarget('  ', 'rir')).toBeNull()
  })

  it('is refused when it is no number of the scale', () => {
    for (const text of ['mało', '1–', '1–2–3', '-1', '6', '1.25', '1–8']) expect(readTarget(text, 'rir')).toBeUndefined()
    for (const text of ['4', '10.5', '11', '2']) expect(readTarget(text, 'rpe')).toBeUndefined()
  })

  it('swaps its ends in RPE, so that the lower number still comes first', () => {
    expect(formatTarget({ min: 1, max: 2 }, 'rir', 'pl')).toBe('1–2')
    expect(formatTarget({ min: 1, max: 2 }, 'rpe', 'pl')).toBe('8–9')
    expect(formatTarget({ min: 1.5, max: 1.5 }, 'rpe', 'pl')).toBe('8,5')
    expect(formatTarget({ min: 0, max: 5 }, 'rpe', 'en')).toBe('5–10')
  })

  it('has nothing to show in reps left for an exercise that counts time', () => {
    const rir = { min: 1, max: 2 }
    expect(targetIn({ rir, measure: 'seconds' }, 'rir')).toBeUndefined()
    expect(targetIn({ rir, measure: 'seconds' }, 'rpe')).toBe(rir)
    expect(targetIn({ rir, measure: 'reps' }, 'rir')).toBe(rir)
  })
})

describe('a rating', () => {
  it('stands for all the easier sets when it is the last one', () => {
    expect(formatRating(5, 'rir', 'en')).toBe('5+')
    expect(formatRating(5, 'rpe', 'en')).toBe('≤5')
    expect(formatRating(0, 'rpe', 'en')).toBe('10')
    expect(formatRating(1.5, 'rir', 'pl')).toBe('1,5')
  })

  it('is listed for each set, with a dash where there is none', () => {
    expect(formatRatings([set(3), set(), set(0)], 'rir', 'en')).toBe('RIR 3, –, 0')
    expect(formatRatings([set(3), set(), set(0)], 'rpe', 'en')).toBe('RPE 7, –, 10')
    expect(formatRatings([set(), set()], 'rir', 'en')).toBe('')
  })

  it('is too hard below the least the coach wants left, never above the most', () => {
    const target = { min: 1, max: 2 }
    expect(isTooHard([set(3), set(2), set(0.5)], target)).toBe(true)
    expect(isTooHard([set(5), set(1), set()], target)).toBe(false)
    expect(isTooHard([set(0)], undefined)).toBe(false)
  })
})
