import type { BodyPart } from './bodyParts'

/*
 * The figure of the body map: what `src/components/BodyMap.tsx` draws, and what a point on it is
 * placed and named by. All in units of its own, the same at every size on the screen.
 */

export const SIDES = ['front', 'back'] as const
export type Side = (typeof SIDES)[number]

/** The part of the units that is drawn; its middle is at `MIDDLE`. */
export const FIGURE = { left: 22, top: 4, width: 156, height: 402 }
export const MIDDLE = 100

/** What a place on the body is called; see `spotOf`. The names are in src/i18n. */
export type Region =
  | 'head'
  | 'backOfHead'
  | 'neck'
  | 'nape'
  | 'collarbone'
  | 'upperBack'
  | 'shoulder'
  | 'chest'
  | 'shoulderBlade'
  | 'middleBack'
  | 'lowerBack'
  | 'abdomen'
  | 'upperArm'
  | 'elbow'
  | 'forearm'
  | 'wrist'
  | 'hand'
  | 'hip'
  | 'groin'
  | 'buttock'
  | 'thigh'
  | 'innerThigh'
  | 'knee'
  | 'shin'
  | 'calf'
  | 'ankle'
  | 'foot'
  | 'heel'

/** Half of a figure; the other half is its mirror image. `part` is missing where no sets are counted. */
export const HALVES: Record<Side, { part: BodyPart | null; region: Region; shape: string }[]> = {
  front: [
    { part: 'neck', region: 'neck', shape: 'M101 55 L109 52 L110 64 L101 67Z' },
    { part: 'traps', region: 'collarbone', shape: 'M101 69 L112 66 L132 77 L101 81Z' },
    { part: 'shoulders', region: 'shoulder', shape: 'M134 78 Q158 80 160 108 Q150 112 142 104 Q138 90 126 82Z' },
    { part: 'chest', region: 'chest', shape: 'M102 84 L126 85 Q138 94 140 110 Q134 126 116 126 Q104 124 102 118Z' },
    { part: 'biceps', region: 'upperArm', shape: 'M144 110 Q154 116 160 112 Q166 134 162 152 Q154 158 148 150 Q142 130 144 110Z' },
    { part: 'forearms', region: 'forearm', shape: 'M150 158 Q158 162 163 156 Q172 180 172 206 L162 208 Q152 184 150 158Z' },
    { part: 'abs', region: 'abdomen', shape: 'M102 130 L120 130 L120 186 Q112 200 102 204Z' },
    { part: 'abs', region: 'abdomen', shape: 'M123 130 Q134 128 138 118 L134 160 Q134 176 137 188 L123 186Z' },
    { part: 'abductors', region: 'hip', shape: 'M124 191 L139 193 L145 214 L127 216Z' },
    { part: 'quads', region: 'thigh', shape: 'M121 222 L145 218 Q151 252 141 296 Q132 304 124 298 Q117 262 121 222Z' },
    { part: 'adductors', region: 'innerThigh', shape: 'M102 214 L118 220 Q115 254 119 284 Q106 258 102 214Z' },
    { part: null, region: 'shin', shape: 'M122 318 L141 318 Q144 344 134 384 L125 384 Q118 346 122 318Z' },
  ],
  back: [
    { part: 'neck', region: 'nape', shape: 'M101 55 L109 52 L110 63 L101 66Z' },
    { part: 'traps', region: 'upperBack', shape: 'M101 68 L112 65 L132 78 L113 100 L104 126 L101 126Z' },
    { part: 'shoulders', region: 'shoulder', shape: 'M134 78 Q158 80 160 108 Q150 112 142 104 Q138 90 126 82Z' },
    { part: 'middleBack', region: 'shoulderBlade', shape: 'M116 103 L134 84 Q140 95 141 109 L110 121Z' },
    { part: 'lats', region: 'middleBack', shape: 'M109 124 L141 112 Q138 144 122 162 L104 148 L104 132Z' },
    { part: 'triceps', region: 'upperArm', shape: 'M144 110 Q154 116 160 112 Q166 134 162 152 Q154 158 148 150 Q142 130 144 110Z' },
    { part: 'forearms', region: 'forearm', shape: 'M150 158 Q158 162 163 156 Q172 180 172 206 L162 208 Q152 184 150 158Z' },
    { part: 'lowerBack', region: 'lowerBack', shape: 'M102 153 L120 167 L122 192 L102 198Z' },
    { part: null, region: 'lowerBack', shape: 'M125 164 L136 146 L137 188 L125 190Z' },
    { part: 'glutes', region: 'buttock', shape: 'M102 202 L139 194 Q148 214 142 234 Q124 244 102 232Z' },
    { part: 'hamstrings', region: 'thigh', shape: 'M104 238 Q122 248 143 238 Q148 268 139 298 L122 298 Q108 268 104 238Z' },
    { part: 'calves', region: 'calf', shape: 'M120 306 L141 306 Q148 330 137 356 L133 384 L126 384 Q116 336 120 306Z' },
  ],
}

type Ellipse = { cx: number; cy: number; rx: number; ry: number }
/** Across the middle, so drawn once. */
export const HEAD: Ellipse = { cx: MIDDLE, cy: 30, rx: 19, ry: 24 }
export const NECK = { x: 91, y: 50, width: 18, height: 16 }
/** In each half. */
export const HAND: Ellipse = { cx: 168, cy: 219, rx: 7, ry: 10 }
export const KNEE: Record<Side, Ellipse> = {
  front: { cx: 131, cy: 308, rx: 8, ry: 8 },
  back: { cx: 131, cy: 301, rx: 8, ry: 3 },
}
export const FOOT = 'M124 388 L136 388 L144 402 L122 402Z'
/** Not drawn: the bare triangle between the belly, the hip and the thigh. */
const GROIN = 'M100 206 L120 189 L124 191 L127 216 L118 220 L100 213Z'

type Corner = readonly [x: number, y: number]
/** How many straight lines stand for a curve. */
const LINES = 8

/** The corners of a shape made of `M`, `L`, `Q` and `Z`, with its curves as short lines. */
function outlineOf(shape: string): Corner[] {
  const corners: Corner[] = []
  for (const [, command, numbers] of shape.matchAll(/([MLQ])([^MLQZ]*)/g)) {
    const [a, b, c, d] = numbers!.trim().split(/\s+/).map(Number) as [number, number, number, number]
    if (command !== 'Q') {
      corners.push([a, b])
      continue
    }
    const [x, y] = corners.at(-1)!
    for (let line = 1; line <= LINES; line++) {
      const t = line / LINES
      const at = (from: number, control: number, to: number) => (1 - t) ** 2 * from + 2 * t * (1 - t) * control + t ** 2 * to
      corners.push([at(x, a, c), at(y, b, d)])
    }
  }
  return corners
}

const ellipseOutline = ({ cx, cy, rx, ry }: Ellipse): Corner[] =>
  Array.from({ length: 4 * LINES }, (_, line) => {
    const angle = (line / (2 * LINES)) * Math.PI
    return [cx + rx * Math.cos(angle), cy + ry * Math.sin(angle)]
  })

const outlinesOf = (side: Side): { region: Region; outline: Corner[] }[] => {
  const isFront = side === 'front'
  const { x, y, width, height } = NECK
  return [
    ...HALVES[side].map(({ region, shape }) => ({ region, outline: outlineOf(shape) })),
    { region: isFront ? 'head' : 'backOfHead', outline: ellipseOutline(HEAD) },
    { region: isFront ? 'neck' : 'nape', outline: [[x, y], [x + width, y], [x + width, y + height], [x, y + height]] },
    { region: 'hand', outline: ellipseOutline(HAND) },
    { region: 'knee', outline: ellipseOutline(KNEE[side]) },
    { region: isFront ? 'foot' : 'heel', outline: outlineOf(FOOT) },
    ...(isFront ? [{ region: 'groin' as const, outline: outlineOf(GROIN) }] : []),
  ]
}
const OUTLINES = { front: outlinesOf('front'), back: outlinesOf('back') }

/** Everything in the half at the viewer's right, from `MIDDLE` on, as corners to measure by. */
export const halfShapes = (side: Side) => OUTLINES[side]
