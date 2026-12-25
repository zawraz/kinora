import { v, type Infer } from 'convex/values'
import { FIGURE, halfShapes, MIDDLE, SIDES, type Region, type Side } from './bodyFigure'

/** A place on the body: a side of the figure, and where on it, in the figure's own units. */
export const vBodyPlace = v.object({ side: v.union(v.literal('front'), v.literal('back')), x: v.number(), y: v.number() })
export type BodyPlace = Infer<typeof vBodyPlace>

/** Where a place is, in words. Right and left are the client's own. */
export type Spot = { half: 'left' | 'right'; region: Region } | { half: 'middle'; region: Across }

/** How far from its shapes the figure still goes: enough for the lines between them and a tap at the edge. */
const MARGIN = 6
/** How far from the middle of the body a place is still in the middle, not at the left or the right. */
const MIDDLE_WIDTH = 4
/**
 * The regions with a name for the middle of the body: they go across it, or meet there, as the buttocks
 * do at the tailbone. The thighs reach it too, but between them there is only one leg or the other.
 */
const ACROSS = [
  'head', 'backOfHead', 'neck', 'nape', 'collarbone', 'chest', 'upperBack', 'middleBack', 'lowerBack', 'abdomen',
  'groin', 'buttock',
] as const satisfies readonly Region[]
type Across = (typeof ACROSS)[number]
const isAcross = (region: Region): region is Across => (ACROSS as readonly Region[]).includes(region)
/** The joints have no shape of their own: they are where one region ends and the next begins. */
const JOINTS: { region: Region; between: readonly Region[]; from: number; to: number }[] = [
  { region: 'elbow', between: ['upperArm', 'forearm'], from: 147, to: 163 },
  { region: 'wrist', between: ['forearm', 'hand'], from: 200, to: 211 },
  { region: 'knee', between: ['thigh', 'shin', 'calf'], from: 294, to: 316 },
  { region: 'ankle', between: ['shin', 'calf', 'foot', 'heel'], from: 377, to: 391 },
]

/** How far a point is from a shape; nothing inside it. */
function distanceTo(outline: readonly (readonly [number, number])[], x: number, y: number): number {
  let isInside = false
  let nearest = Infinity
  outline.forEach(([ax, ay], index) => {
    const [bx, by] = outline[(index + 1) % outline.length]!
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) isInside = !isInside
    const [dx, dy] = [bx - ax, by - ay]
    // A shape that ends where it began has a last line without a length.
    const along = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
    nearest = Math.min(nearest, Math.hypot(x - ax - along * dx, y - ay - along * dy))
  })
  return isInside ? 0 : nearest
}

/** The region whose shape is the nearest. */
function nearestTo({ side, x, y }: BodyPlace): { region: Region; distance: number } {
  // Both halves are the same, so one is enough.
  const across = MIDDLE + Math.abs(x - MIDDLE)
  return halfShapes(side)
    .map(({ region, outline }) => ({ region, distance: distanceTo(outline, across, y) }))
    .reduce((best, each) => (each.distance < best.distance ? each : best))
}

/** Whether a place is on the body, and not beside it. */
export const isOnFigure = (place: BodyPlace): boolean =>
  Number.isFinite(place.x) && Number.isFinite(place.y) && nearestTo(place).distance <= MARGIN

/** What part of the body a place is on. The one rule for its name; `placeName` in src/lib/points.ts says it. */
export function spotOf(place: BodyPlace): Spot {
  const { side, x, y } = place
  const nearest = nearestTo(place).region
  const joint = JOINTS.find(({ between, from, to }) => between.includes(nearest) && y >= from && y <= to)
  const region = joint?.region ?? nearest
  if (isAcross(region) && Math.abs(x - MIDDLE) < MIDDLE_WIDTH) return { region, half: 'middle' }
  // Someone facing us has their right at our left, and someone facing away at our right.
  return { region, half: x < MIDDLE === (side === 'front') ? 'right' : 'left' }
}

/** A place as it is kept: a tenth of a unit is less than anyone can see. */
export const roundedPlace = ({ side, x, y }: BodyPlace): BodyPlace => ({
  side,
  x: Math.round(x * 10) / 10,
  y: Math.round(y * 10) / 10,
})

export const isSamePlace = (a: BodyPlace, b: BodyPlace): boolean => a.side === b.side && a.x === b.x && a.y === b.y

const STEP = 3
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as const
export type Arrow = keyof typeof ARROWS
export const isArrow = (key: string): key is Arrow => Object.hasOwn(ARROWS, key)

/**
 * The next place on the body in a direction, over what is beside it, such as between the chest and an
 * arm. The back is at the right of the front, as on the screen. The same place when there is none.
 */
export function movedPlace(place: BodyPlace, arrow: Arrow): BodyPlace {
  const [dx, dy] = ARROWS[arrow]
  const { left, top, width, height } = FIGURE
  const walk = (side: Side, fromX: number, fromY: number): BodyPlace | undefined => {
    for (
      let [x, y] = [fromX, fromY];
      x >= left && x <= left + width && y >= top && y <= top + height;
      x += dx * STEP, y += dy * STEP
    ) {
      const next = roundedPlace({ side, x, y })
      if (isOnFigure(next)) return next
    }
  }
  const next = walk(place.side, place.x + dx * STEP, place.y + dy * STEP)
  if (next || dx === 0) return next ?? place
  const other = SIDES[SIDES.indexOf(place.side) + dx]
  return (other && walk(other, dx > 0 ? left : left + width, place.y)) ?? place
}
