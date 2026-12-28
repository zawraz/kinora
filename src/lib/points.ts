import { ConvexError } from 'convex/values'
import type { TFunction } from 'i18next'
import { FIGURE, MIDDLE, type Region, type Side } from '../../convex/model/bodyFigure'
import { spotOf, type BodyPlace } from '../../convex/model/bodyPlaces'
import { MAX_POINTS } from '../../convex/model/bodyPoints'

/** Regions seen from both sides: these always say which one, the others only at the back. */
const EITHER_SIDE: readonly Region[] = ['thigh', 'hip']
const FRONT_UNLESS_SAID: readonly Region[] = [
  'shoulder', 'upperArm', 'elbow', 'forearm', 'wrist', 'hand', 'knee', 'ankle',
]

/** What a place on the body is called, such as "Right shoulder" or "Lower back, left". */
export function placeName(place: BodyPlace, t: TFunction): string {
  const spot = spotOf(place)
  const name =
    spot.half === 'middle' ? t(`points.places.middle.${spot.region}`) : t(`points.places.${spot.half}.${spot.region}`)
  const saysSide =
    EITHER_SIDE.includes(spot.region) || (place.side === 'back' && FRONT_UNLESS_SAID.includes(spot.region))
  return saysSide ? t(`points.onSide.${place.side}`, { place: name }) : name
}

/** The title of the form for a new point, such as "New point: right thigh, front". */
export function newPointTitle(place: BodyPlace, t: TFunction): string {
  const name = placeName(place, t)
  return t('points.new', { place: name.charAt(0).toLowerCase() + name.slice(1) })
}

/** Where a new point starts when no place was tapped, as with a keyboard: in the middle of the body. */
export const middleOf = (side: Side): BodyPlace => ({ side, x: MIDDLE, y: 160 })

/** Where on a drawn figure a place is, as CSS. */
export const positionOf = ({ x, y }: BodyPlace) => ({
  left: `${((x - FIGURE.left) / FIGURE.width) * 100}%`,
  top: `${((y - FIGURE.top) / FIGURE.height) * 100}%`,
})

type Tap = { clientX: number; clientY: number }
type Box = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>

/** The place under a tap on a figure that is drawn in `box`. */
export const placeUnder = (tap: Tap, box: Box, side: Side): BodyPlace => ({
  side,
  x: FIGURE.left + ((tap.clientX - box.left) / box.width) * FIGURE.width,
  y: FIGURE.top + ((tap.clientY - box.top) / box.height) * FIGURE.height,
})

/** The point nearest to a tap on a side, if any is within `reach` pixels of it. */
export function pointUnder<T extends { place: BodyPlace }>(
  points: readonly T[],
  tap: Tap,
  box: Box,
  side: Side,
  reach: number,
): T | undefined {
  const { x, y } = placeUnder(tap, box, side)
  // The figure keeps its proportions, so one scale does for both directions.
  const scale = box.width / FIGURE.width
  return points
    .filter(({ place }) => place.side === side)
    .map((point) => ({ point, distance: Math.hypot(point.place.x - x, point.place.y - y) * scale }))
    .filter(({ distance }) => distance <= reach)
    .sort((a, b) => a.distance - b.distance)[0]?.point
}

/** Why a change to a point failed, when trying again wouldn't help; null for anything else. */
export function pointProblem(error: unknown, t: TFunction): string | null {
  const code = error instanceof ConvexError ? error.data?.code : undefined
  if (code === 'TOO_MANY_POINTS') return t('points.tooMany', { number: MAX_POINTS })
  if (code === 'POINT_NOT_FOUND') return t('points.gone')
  if (code === 'POINT_CHANGED') return t('points.justChanged')
  if (code === 'POINT_EMPTY') return t('points.empty')
  return null
}
