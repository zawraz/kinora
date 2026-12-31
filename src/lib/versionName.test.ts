import { expect, it } from 'vitest'
import { versionName } from './versionName'

it('is only the number in production, and has the short commit elsewhere', () => {
  expect(versionName('0.3.0', null)).toBe('0.3.0')
  expect(versionName('0.3.0', 'eb1ce91a5a7f0f3e9b1c2d3e4f5a6b7c8d9e0f1a')).toBe('0.3.0 (eb1ce91)')
})
