import { describe, expect, it } from 'vitest'
import { MEASURES, type Sizes } from '../../convex/model/sizes'
import { historyOf, LABEL_GAP, placeSizes, sizeText, spreadLabels } from './sizes'

const point = (day: string, sizes: Sizes) => ({ day, sizes })
const POINTS = [
  point('2026-11-01', { chest: 100, waist: 90 }),
  point('2026-11-11', { chest: 101 }),
  point('2026-11-21', { chest: 102, waist: 88, calf: 38 }),
  point('2026-12-11', { waist: 86, calf: 39 }),
]

it('says a size with one decimal, always', () => {
  expect(sizeText(84, 'en')).toBe('84.0 cm')
  expect(sizeText(103.2, 'pl')).toBe('103,2 cm')
})

it('finds the first and the last real value of each measure, also in older entries', () => {
  const history = historyOf(POINTS)
  expect(history.chest).toEqual({ first: { day: '2026-11-01', cm: 100 }, last: { day: '2026-11-21', cm: 102 } })
  expect(history.calf).toEqual({ first: { day: '2026-11-21', cm: 38 }, last: { day: '2026-12-11', cm: 39 } })
  expect(history.arm).toBeUndefined()
})

describe('the graph', () => {
  it('shows the change from a common starting point, on a true time scale', () => {
    const { zero, lines, from, to } = placeSizes(POINTS, ['chest', 'waist'])!
    expect([from, to]).toEqual(['2026-11-01', '2026-12-11'])
    expect(lines.map(({ measure }) => measure)).toEqual(['chest', 'waist'])
    const [chest, waist] = lines
    expect(chest!.marks.map(({ left }) => left)).toEqual([0, 25, 50])
    expect(chest!.marks[0]!.top).toBe(zero)
    expect(waist!.marks[0]).toEqual({ left: 0, top: zero })
    // Up 2 and down 4 are drawn on one scale.
    expect(waist!.marks.at(-1)!.top - zero).toBeCloseTo(2 * (zero - chest!.marks.at(-1)!.top))
  })

  it('has no mark for a day a measure was skipped: the line goes straight to the next real one', () => {
    const waist = placeSizes(POINTS, ['chest', 'waist'])!.lines[1]!
    expect(waist.marks.map(({ left }) => left)).toEqual([0, 50, 100])
    expect(waist.path).toBe(`M0 ${waist.marks[0]!.top}` + waist.marks.slice(1).map(({ left, top }) => `L${left} ${top}`).join(''))
  })

  it('begins a measure that was first measured later at the common point too, level up to its first mark', () => {
    const { zero, lines } = placeSizes(POINTS, ['chest', 'calf'])!
    const calf = lines.find(({ measure }) => measure === 'calf')!
    expect(calf.marks[0]).toEqual({ left: 50, top: zero })
    expect(calf.path.startsWith(`M0 ${zero}L50 ${zero}`)).toBe(true)
  })

  it('is of what is on it: its days and its scale', () => {
    const { from, to, zero, lines } = placeSizes(POINTS, ['calf'])!
    expect([from, to]).toEqual(['2026-11-21', '2026-12-11'])
    expect(lines[0]!.marks).toHaveLength(2)
    expect(lines[0]!.marks[0]).toEqual({ left: 0, top: zero })
  })

  it('is none until something on it was measured twice', () => {
    expect(placeSizes([], MEASURES)).toBeNull()
    expect(placeSizes(POINTS, [])).toBeNull()
    expect(placeSizes(POINTS.slice(0, 1), MEASURES)).toBeNull()
    expect(placeSizes([point('2026-11-01', { chest: 100 }), point('2026-11-08', { waist: 90 })], MEASURES)).toBeNull()
  })

  it('stays within its height when nothing changes', () => {
    const { zero, lines } = placeSizes([point('2026-11-01', { arm: 36 }), point('2026-11-08', { arm: 36 })], MEASURES)!
    expect(zero).toBe(50)
    expect(lines[0]!.marks[1]).toEqual({ left: 100, top: 50 })
  })
})

describe('the labels at the ends', () => {
  const check = (wanted: number[]) => {
    const tops = spreadLabels(wanted)
    tops.forEach((top, index) => {
      expect(top).toBeGreaterThanOrEqual(LABEL_GAP / 2 - 1e-9)
      expect(top).toBeLessThanOrEqual(100 - LABEL_GAP / 2 + 1e-9)
      if (index > 0) expect(top - tops[index - 1]!).toBeGreaterThanOrEqual(LABEL_GAP - 1e-9)
    })
    return tops
  }

  it('stay beside their lines where there is room', () => {
    expect(check([20, 50, 80])).toEqual([20, 50, 80])
    expect(check([])).toEqual([])
  })

  it('never cover each other, also all seven at one place or at an edge', () => {
    for (const top of [7.5, 30, 50, 92.5]) check(Array(7).fill(top))
    check([7.5, 8, 9, 50, 50.1, 92, 92.5])
    expect(check([50, 50])).toEqual([50 - LABEL_GAP / 2, 50 + LABEL_GAP / 2])
  })
})
