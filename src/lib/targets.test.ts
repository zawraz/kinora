import { expect, it } from 'vitest'
import { aimRange, isOutside, startFrom, weightRange } from './targets'

it('reads the range of the coach’s weights, a dash after a number being a range', () => {
  expect(weightRange('60–70')).toEqual({ min: 60, max: 70 })
  expect(weightRange('60-70 kg')).toEqual({ min: 60, max: 70 })
  expect(weightRange('−30 to −20')).toEqual({ min: -30, max: -20 })
  expect(weightRange('-22,5')).toEqual({ min: -22.5, max: -22.5 })
  expect(weightRange('')).toBeUndefined()
  expect(weightRange(undefined)).toBeUndefined()
})

it('reads the range of the coach’s aim', () => {
  expect(aimRange('6–10')).toEqual({ min: 6, max: 10 })
  expect(aimRange('12')).toEqual({ min: 12, max: 12 })
  expect(aimRange('')).toBeUndefined()
})

it('starts from the last time only within the coach’s range, and otherwise at its nearest end', () => {
  const range = { min: 6, max: 10 }
  for (const last of [6, 8, 10]) expect(startFrom(range, last)).toBe(last)
  for (const last of [5, undefined]) expect(startFrom(range, last)).toBe(6)
  expect(startFrom(range, 11)).toBe(10)
  // One value is what the coach wants, whatever was done.
  expect(startFrom({ min: 8, max: 8 }, 10)).toBe(8)
  // Without the coach's numbers there is only the last time to go by.
  expect(startFrom(undefined, 7)).toBe(7)
  expect(startFrom(undefined, undefined)).toBeUndefined()
})

it('tells a value outside what the coach asked for, when they asked for anything', () => {
  const range = { min: 6, max: 10 }
  for (const value of [6, 8, 10]) expect(isOutside(range, value)).toBe(false)
  for (const value of [5, 10.5]) expect(isOutside(range, value)).toBe(true)
  expect(isOutside(undefined, 5)).toBe(false)
})
