import { expect, it } from 'vitest'
import { lowestAim, lowestWeight } from './targets'

it('reads the lowest of the coach’s weights, a dash after a number being a range', () => {
  expect(lowestWeight('60–70')).toBe(60)
  expect(lowestWeight('60-70 kg')).toBe(60)
  expect(lowestWeight('−30 to −20')).toBe(-30)
  expect(lowestWeight('-22,5')).toBe(-22.5)
  expect(lowestWeight('')).toBeUndefined()
  expect(lowestWeight(undefined)).toBeUndefined()
})

it('reads the lowest number of the coach’s aim', () => {
  expect(lowestAim('6–10')).toBe(6)
  expect(lowestAim('12')).toBe(12)
  expect(lowestAim('')).toBeUndefined()
})
