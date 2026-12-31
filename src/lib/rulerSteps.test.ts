import { describe, expect, it } from 'vitest'
import type { Scale } from '../components/Ruler'
import { COUNT, KM, METERS, MINUTES, SHORT_MINUTES, TOTAL_MINUTES } from './enduranceScales'
import { marksBetween, numberAt, placeOf, stepFrom, stretchesOf } from './rulerSteps'
import { KG, REPS, SECONDS } from './workoutScales'

const ALL = { REPS, SECONDS, KG, COUNT, MINUTES, SHORT_MINUTES, TOTAL_MINUTES, KM, METERS }
const isOn = (value: number, step: number) => Math.abs(value / step - Math.round(value / step)) < 1e-9

describe.each(Object.entries<Scale>(ALL))('%s', (_, scale) => {
  it('changes its marks only on a mark of both stretches, and never to finer steps', () => {
    const all = stretchesOf(scale)
    all.slice(1).forEach(({ from, step }, index) => {
      expect(from).toBeGreaterThan(all[index]!.from)
      expect(step).toBeGreaterThanOrEqual(all[index]!.step)
      expect([isOn(from, step), isOn(from, all[index]!.step)]).toEqual([true, true])
    })
  })

  it('finds the number at the place of every number', () => {
    for (const { at } of marksBetween(scale, 0, 3000)) expect(numberAt(scale, placeOf(scale, at))).toBeCloseTo(at, 6)
  })

  it('has each mark once', () => {
    const marks = marksBetween(scale, 0, 3000).map(({ mark }) => mark)
    expect(new Set(marks).size).toBe(marks.length)
  })
})

it('goes from one mark to the next with the keys, both ways, also where the steps change', () => {
  const walk = (from: number, by: 1 | -1, times: number) => {
    const all = [from]
    for (let i = 0; i < times; i++) all.push(stepFrom(SECONDS, all.at(-1)!, by))
    return all
  }
  expect(walk(110, 1, 4)).toEqual([110, 115, 120, 135, 150])
  expect(walk(150, -1, 4)).toEqual([150, 135, 120, 115, 110])
  // Not past the place where they change.
  expect(stepFrom(SECONDS, 125, -1)).toBe(120)
  expect(stepFrom(SECONDS, 118, 1)).toBe(120)
})

it('is the same below zero, mirrored', () => {
  const scale = { ...KG, further: [{ from: 40, step: 2.5, gap: 12, labelEvery: 10, longEvery: 10 }] }
  expect(placeOf(scale, -60)).toBe(-placeOf(scale, 60))
  expect([stepFrom(scale, -40, -1), stepFrom(scale, -40, 1), stepFrom(scale, 0, -1)]).toEqual([-42.5, -39.5, -0.5])
})
