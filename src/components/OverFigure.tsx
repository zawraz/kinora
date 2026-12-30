import type { MouseEvent, ReactNode } from 'react'
import type { Side } from '../../convex/model/bodyFigure'
import { VIEW } from '../lib/bodyMap'
import { Figure } from './BodyMap'

/** One side of the body with a drawing over it in the same units, and anything else on top, placed by `positionOf`. */
export function OverFigure({
  side,
  drawing,
  isPale = false,
  onTap,
  className,
  children,
}: {
  side: Side
  /** What goes into the svg. */
  drawing: ReactNode
  /** The body steps back, so that the drawing stands out. */
  isPale?: boolean
  onTap?: (event: MouseEvent<HTMLElement>) => void
  /** Sets the height. */
  className: string
  children?: ReactNode
}) {
  return (
    <div
      aria-hidden
      onClick={onTap}
      className={`relative flex-none ${isPale ? '[&>svg:first-child_path]:fill-map-none [&>svg:first-child_path]:stroke-grid' : ''}`}
    >
      <Figure side={side} className={`block ${className}`} />
      <svg viewBox={VIEW} className="absolute inset-0 size-full">
        {drawing}
      </svg>
      {children}
    </div>
  )
}
