import { useTranslation } from 'react-i18next'
import { SIDES, type Side } from '../../convex/model/bodyFigure'
import type { BodyPlace } from '../../convex/model/bodyPlaces'
import { positionOf } from '../lib/points'
import { Figure } from './BodyMap'
import { Choice } from './Choice'

/** A point as it is drawn: yellow with its number, or black when it is the one that is open. */
export type Dot = { id: string; place: BodyPlace; number?: number; isOpen?: boolean }

/** A numbered point, on the figure and in the list, where it is a little larger on a phone. */
export function DotMark({ number, isOpen = false, className }: { number?: number; isOpen?: boolean; className: string }) {
  return (
    <span
      className={`flex items-center justify-center rounded-full border-2 border-ink font-display font-normal ${isOpen ? 'bg-ink text-white' : 'bg-signal'} ${className}`}
    >
      {number}
    </span>
  )
}

/** One side of the body with its points on it. Only to look at: a tap is up to what it is in. */
export function PointFigure({ side, dots, className }: { side: Side; dots: Dot[]; className: string }) {
  return (
    <span aria-hidden className="relative block">
      <Figure side={side} className={`block ${className}`} />
      {dots
        .filter(({ place }) => place.side === side)
        .map(({ id, place, number, isOpen }) => (
          <span key={id} style={positionOf(place)} className={`absolute -translate-1/2 ${isOpen ? 'z-10' : ''}`}>
            <DotMark number={number} isOpen={isOpen} className="size-7 text-sm lg:size-8 lg:text-base" />
          </span>
        ))}
    </span>
  )
}

/** On a phone, which side of the body shows; with `dots`, also how many of them are on each. */
export function SideChoice({ side, dots, onChange }: { side: Side; dots?: Dot[]; onChange: (side: Side) => void }) {
  const { t } = useTranslation()
  const countOn = (side: Side) => dots?.filter(({ place }) => place.side === side).length
  return (
    <div className="flex justify-center">
      <Choice
        label={t('points.side')}
        options={SIDES.map((value) => ({
          value,
          label: dots ? t(`points.sideCount.${value}`, { number: countOn(value) }) : t(`points.sides.${value}`),
        }))}
        value={side}
        onChange={onChange}
      />
    </div>
  )
}
