import { describe, expect, it } from 'vitest'
import { levelsAround, placeTrend } from './trend'

describe('the lines of a graph', () => {
  it('are round numbers around the values, never fewer than three', () => {
    expect(levelsAround([6.5, 8], 1)).toEqual([6, 7, 8])
    expect(levelsAround([7], 1)).toEqual([7, 8, 9])
    expect(levelsAround([2, 2.5], 0.5)).toEqual([2, 2.5, 3])
    expect(levelsAround([0, 1.7], 0.5)).toEqual([0, 0.5, 1, 1.5, 2])
  })

  it('are none without values', () => {
    expect(levelsAround([], 1)).toEqual([])
  })

  it('get further apart when there would be too many', () => {
    expect(levelsAround([1, 9.5], 0.5)).toEqual([0, 4, 8, 12])
    expect(levelsAround([5, 11], 1)).toEqual([4, 6, 8, 10, 12])
  })
})

describe('placing a line', () => {
  const levels = [{ value: 0, label: 'a' }, { value: 2, label: 'b' }]
  const points = [
    { day: '2027-01-04', value: 0 },
    { day: '2027-01-11', value: 1 },
    { day: '2027-01-25', value: 2 },
  ]

  it('puts higher values higher, and breaks where a regular entry is missing', () => {
    expect(placeTrend(points, levels, 7).marks).toEqual([
      { left: 0, top: 100, isJoined: false },
      { left: expect.closeTo(33.33, 1), top: 50, isJoined: true },
      { left: 100, top: 0, isJoined: false },
    ])
  })

  it('never breaks irregular entries, and centres a single one', () => {
    expect(placeTrend(points, levels).marks.map(({ isJoined }) => isJoined)).toEqual([false, true, true])
    expect(placeTrend(points.slice(0, 1), levels, 7).marks).toEqual([{ left: 50, top: 100, isJoined: false }])
  })
})
