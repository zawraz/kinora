import { render } from '@testing-library/react'
import { expect, it } from 'vitest'
import { spotOf } from '../../convex/model/bodyPlaces'
import { MEASURES } from '../../convex/model/sizes'
import { MEASURE_PLACES } from '../lib/sizes'
import { MeasureFigure } from './MeasureFigure'

it('has the dot on the client’s right for what there are two of', () => {
  const halves = Object.fromEntries(MEASURES.map((measure) => [measure, spotOf(MEASURE_PLACES[measure].dot).half]))
  expect(halves).toMatchObject({ arm: 'right', thigh: 'right', calf: 'right', chest: 'middle', waist: 'middle', hips: 'middle' })
})

it('has only the right one in yellow, and both sides of what goes around the body', () => {
  const yellow = (measure: (typeof MEASURES)[number]) => {
    const { container, unmount } = render(<MeasureFigure measure={measure} className="" />)
    // The mirrored half is at our left: the client's right from the front, their left from the back.
    const found = [...container.querySelectorAll('.fill-signal')].map((shape) => shape.closest('[transform]') !== null)
    unmount()
    return [found.includes(true), found.includes(false)]
  }
  expect(yellow('arm')).toEqual([true, false])
  expect(yellow('thigh')).toEqual([true, false])
  expect(yellow('calf')).toEqual([false, true])
  for (const measure of ['chest', 'shoulders', 'waist', 'hips'] as const) expect(yellow(measure)).toEqual([true, true])
})
