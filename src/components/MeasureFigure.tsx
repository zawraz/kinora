import type { Measure } from '../../convex/model/sizes'
import { positionOf } from '../lib/points'
import { MEASURE_PLACES } from '../lib/sizes'
import { Figure } from './BodyMap'

/** Where a measurement is taken: the side of the body it is seen best from, the part in yellow and a dot. The text beside it says it in words. */
export function MeasureFigure({ measure, className }: { measure: Measure; className: string }) {
  const { side, parts, isRightOnly, dot } = MEASURE_PLACES[measure]
  return (
    <span aria-hidden className="relative block flex-none">
      <Figure
        side={side}
        fillOf={(part, half) => (parts.includes(part) && (!isRightOnly || half === 'right') ? 'fill-signal' : 'fill-white')}
        className={`block ${className}`}
      />
      <span
        style={positionOf(dot)}
        className="absolute aspect-square w-1/5 max-w-6 min-w-2.5 -translate-1/2 rounded-full border-2 border-white bg-ink"
      />
    </span>
  )
}
