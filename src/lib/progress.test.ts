import { describe, expect, it } from 'vitest'
import type { Id } from '../../convex/_generated/dataModel'
import { formatWeek, today, weekStart } from './dates'
import { changeOf, formatSets, pointsOf, quantitiesOf, ticksFor, type Result } from './progress'

const result = (date: string, ...sets: [number, number | null][]): Result => ({
  id: date as Id<'results'>,
  date,
  sets: sets.map(([amount, kg]) => ({ amount, kg })),
})

describe('days', () => {
  it('starts weeks on Monday, across months and years', () => {
    expect(weekStart('2026-12-21')).toBe('2026-12-21')
    expect(weekStart('2026-12-27')).toBe('2026-12-21')
    expect(weekStart('2027-01-03')).toBe('2026-12-28')
  })

  it('takes today from the clock on the wall, not from UTC', () => {
    expect(today(new Date(2026, 0, 5, 0, 30))).toBe('2026-01-05')
    expect(today(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05')
  })

  it('names a week in the chosen language', () => {
    expect(formatWeek('2026-12-21', 'pl')).toMatch(/^21\s?–\s?27 grudnia$/)
    expect(formatWeek('2026-12-28', 'en')).toMatch(/December 28.*January 3/)
  })
})

describe('progress', () => {
  it('follows the heaviest weight, and leaves out results without one', () => {
    const results = [result('2026-12-01', [8, null]), result('2026-12-08', [8, 50], [6, 55]), result('2026-12-15', [8, 80])]
    expect(quantitiesOf({ measure: 'reps', results })).toEqual(['kg', 'reps'])
    const points = pointsOf(results, 'kg')
    expect(points.map(({ value }) => value)).toEqual([55, 80])
    expect(changeOf(points, 'kg', 'pl')).toEqual({ from: '55', to: '80 kg' })
    expect(pointsOf(results, 'reps').map(({ value }) => value)).toEqual([8, 8, 8])
  })

  it('counts less assistance as more', () => {
    const points = pointsOf([result('2026-12-01', [8, -30]), result('2026-12-08', [8, -25], [8, -20])], 'kg')
    expect(changeOf(points, 'kg', 'pl')).toEqual({ from: '−30', to: '−20 kg' })
  })

  it('goes by reps or seconds without a weight', () => {
    expect(quantitiesOf({ measure: 'seconds', results: [result('2026-12-01', [40, null])] })).toEqual(['seconds'])
    expect(changeOf([], 'reps', 'pl')).toBeNull()
  })

  it('follows the resistance of a machine, after the time or the reps', () => {
    const onLevel = (date: string, level: number): Result => ({ id: date as Id<'results'>, date, sets: [{ amount: 30, kg: null, level }] })
    const results = [result('2026-12-01', [30, 20]), onLevel('2026-12-08', 5), onLevel('2026-12-15', 7)]
    expect(quantitiesOf({ measure: 'seconds', results })).toEqual(['seconds', 'level', 'kg'])
    expect(quantitiesOf({ measure: 'seconds', results: results.slice(0, 1) })).toEqual(['kg', 'seconds'])
    expect(quantitiesOf({ measure: 'seconds', load: 'none', results: results.slice(0, 1) })).toEqual(['seconds', 'kg'])
    expect(changeOf(pointsOf(results, 'level'), 'level', 'en')).toEqual({ from: '5', to: '7' })
    expect(formatSets(results[1]!.sets, 'seconds', 'en')).toBe('30 s × level 5')
  })

  it('writes sets the way coaches do', () => {
    expect(formatSets(result('x', [8, 16], [8, 16], [7, 16]).sets, 'reps', 'pl')).toBe('8, 8, 7 × 16 kg')
    expect(formatSets(result('x', [8, 22.5], [6, 25]).sets, 'reps', 'pl')).toBe('8 × 22,5 kg, 6 × 25 kg')
    expect(formatSets(result('x', [60, null], [45, null]).sets, 'seconds', 'en')).toBe('60, 45 s')
  })

  it.each([
    [[50, 80], [50, 60, 70, 80]],
    [[80], [80, 81]],
    [[-30, -22.5], [-30, -28, -26, -24, -22]],
    [[2, 97], [0, 50, 100]],
  ])('puts round numbers around %j', (values, ticks) => {
    expect(ticksFor(values)).toEqual(ticks)
  })
})
