import { FIGURE, FOOT, HALVES, HAND, HEAD, KNEE, MIDDLE, NECK, SIDES, type Side } from '../../convex/model/bodyFigure'
import type { BodyPart } from '../../convex/model/bodyParts'
import { LEVELS } from '../lib/bodyMap'

/** The other half of a figure is the mirror image of the first, which is the one at our right. */
const MIRRORS = [undefined, `matrix(-1 0 0 1 ${2 * MIDDLE} 0)`]
/** Whose half it is, as the person has it: someone facing us has their right at our left. */
type Half = 'left' | 'right'
const halfOf = (side: Side, mirror: string | undefined): Half => ((mirror === undefined) === (side === 'front') ? 'left' : 'right')
const VIEW = `${FIGURE.left} ${FIGURE.top} ${FIGURE.width} ${FIGURE.height}`

/** One side of the body, each part in the colour `fillOf` gives it; white without. */
export function Figure({
  side,
  fillOf = () => LEVELS[0],
  onToggle,
  className = '',
}: {
  side: Side
  /** `half` is the person's own left or right. */
  fillOf?: (part: BodyPart, half: Half) => string
  onToggle?: (part: BodyPart) => void
  /** Sets the height. */
  className?: string
}) {
  return (
    <svg viewBox={VIEW} className={`w-auto fill-map-none ${className}`}>
      <ellipse {...HEAD} />
      <rect {...NECK} />
      {MIRRORS.map((mirror) => (
        <g key={mirror ?? 'half'} transform={mirror}>
          {HALVES[side].map(({ part, shape }) =>
            part ? (
              <path
                key={shape}
                d={shape}
                strokeWidth="1.2"
                className={`stroke-map-line ${fillOf(part, halfOf(side, mirror))} ${onToggle ? 'cursor-pointer' : ''}`}
                onClick={onToggle && (() => onToggle(part))}
              />
            ) : (
              <path key={shape} d={shape} />
            ),
          )}
          <ellipse {...HAND} />
          <ellipse {...KNEE[side]} />
          <path d={FOOT} />
        </g>
      ))}
    </svg>
  )
}

/**
 * The body from the front and from the back, each part in the colour `fillOf` gives it. With
 * `onToggle` a tap picks a part; that is a shortcut, so the same choice must also be on offer as
 * buttons.
 */
export function BodyMap({
  label,
  fillOf,
  onToggle,
  className = '',
}: {
  label?: string
  fillOf: (part: BodyPart) => string
  onToggle?: (part: BodyPart) => void
  /** Sets the height. */
  className?: string
}) {
  return (
    <div role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : true} className="flex gap-4">
      {SIDES.map((side) => (
        <Figure key={side} side={side} fillOf={fillOf} onToggle={onToggle} className={className} />
      ))}
    </div>
  )
}

/** How many sets each colour stands for, as `levelOf` picks them. */
const RANGES = ['0', '1–3', '4–6', '7+']

/** What the colours of the body map mean. The map's own label says it in words. */
export function BodyMapLegend({ title }: { title: string }) {
  return (
    <div aria-hidden className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 font-semibold">
      <span>{title}</span>
      {LEVELS.map((level, index) => (
        <span key={level} className="flex items-center gap-1">
          <svg viewBox="0 0 26 14" className={`h-3.5 ${level} stroke-map-line`}>
            <rect x="0.5" y="0.5" width="25" height="13" />
          </svg>
          {RANGES[index]}
        </span>
      ))}
    </div>
  )
}
