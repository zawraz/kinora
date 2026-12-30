import type { Side } from '../../convex/model/bodyFigure'
import type { BodyPlace } from '../../convex/model/bodyPlaces'
import type { BodyPart } from '../../convex/model/bodyParts'
import type { ChainMuscle, DeepMuscle } from './muscles'

/** Muscles that work together in one plane of movement, each a point on one half of the body. */

export const PLANES = ['sagittal', 'frontal', 'transverse'] as const
type Plane = (typeof PLANES)[number]
/** What each group of a chain's muscles is coloured with. */
export const LIMBS = { torso: 'bg-card-b', upper: 'bg-signal', lower: 'bg-map-3' } as const
export type Limb = keyof typeof LIMBS

type Muscle = BodyPart | DeepMuscle | ChainMuscle
type Row = readonly [muscle: Muscle, limb: Limb, side: Side, x: number, y: number]
const LISTS = [
  {
    id: 'flexion',
    plane: 'sagittal',
    spots: [
      ['neckFlexors', 'torso', 'front', 105, 60],
      ['frontShoulder', 'upper', 'front', 142, 90],
      ['chest', 'upper', 'front', 121, 105],
      ['bicepsAndBrachialis', 'upper', 'front', 155, 134],
      ['forearmFlexors', 'upper', 'front', 162, 182],
      ['rectusAbdominis', 'torso', 'front', 111, 156],
      ['iliopsoas', 'lower', 'front', 118, 204],
      ['rectusFemoris', 'lower', 'front', 134, 256],
      ['tibialisAnterior', 'lower', 'front', 134, 342],
    ],
  },
  {
    id: 'extension',
    plane: 'sagittal',
    spots: [
      ['rearShoulder', 'upper', 'back', 150, 92],
      ['triceps', 'upper', 'back', 155, 130],
      ['forearmExtensors', 'upper', 'back', 162, 182],
      ['lats', 'upper', 'back', 124, 138],
      ['erectorSpinae', 'torso', 'back', 110, 118],
      ['multifidus', 'torso', 'back', 105, 178],
      ['gluteusMaximus', 'lower', 'back', 124, 216],
      ['hamstrings', 'lower', 'back', 124, 268],
      ['calves', 'lower', 'back', 131, 330],
    ],
  },
  {
    id: 'outerSide',
    plane: 'frontal',
    spots: [
      ['obliques', 'torso', 'front', 130, 158],
      ['tensorFasciaeLatae', 'lower', 'front', 136, 206],
      ['peroneals', 'lower', 'front', 139, 334],
      ['upperTraps', 'upper', 'back', 111, 70],
      ['supraspinatus', 'upper', 'back', 133, 82],
      ['middleShoulder', 'upper', 'back', 157, 98],
      ['quadratusLumborum', 'torso', 'back', 126, 174],
      ['gluteusMedius', 'lower', 'back', 130, 202],
    ],
  },
  {
    id: 'innerSide',
    plane: 'frontal',
    spots: [
      ['lowerChest', 'upper', 'front', 118, 118],
      ['transverseAbdominis', 'torso', 'front', 112, 170],
      ['adductors', 'lower', 'front', 111, 242],
      ['gracilis', 'lower', 'front', 112, 282],
      ['teresMajor', 'upper', 'back', 138, 113],
      ['lats', 'upper', 'back', 124, 138],
      ['tibialisPosterior', 'lower', 'back', 126, 344],
    ],
  },
  {
    id: 'inwardRotation',
    plane: 'transverse',
    spots: [
      ['subscapularis', 'upper', 'front', 146, 92],
      ['chest', 'upper', 'front', 119, 106],
      ['pronatorTeres', 'upper', 'front', 156, 168],
      ['externalOblique', 'torso', 'front', 130, 150],
      ['internalObliqueOtherSide', 'torso', 'front', 78, 176],
      ['tensorFasciaeLatae', 'lower', 'front', 136, 206],
      ['adductors', 'lower', 'front', 112, 246],
      ['gluteusMinimus', 'lower', 'back', 138, 206],
    ],
  },
  {
    id: 'outwardRotation',
    plane: 'transverse',
    spots: [
      ['supinator', 'upper', 'front', 160, 166],
      ['rhomboids', 'torso', 'back', 108, 106],
      ['infraspinatus', 'upper', 'back', 129, 92],
      ['teresMinor', 'upper', 'back', 147, 112],
      ['multifidus', 'torso', 'back', 105, 170],
      ['piriformis', 'lower', 'back', 114, 208],
      ['gluteusMaximus', 'lower', 'back', 130, 232],
    ],
  },
] as const satisfies { id: string; plane: Plane; spots: Row[] }[]

/** `isArm` is for those on the arm, which has a line of its own. */
export type Spot = { muscle: Muscle; limb: Limb; place: BodyPlace; isArm: boolean; number: number }
export type Chain = { id: (typeof LISTS)[number]['id']; plane: Plane; spots: Spot[] }

/** Beside the trunk, where the arm begins. */
const ARM = 126

/** Numbered along the lines: down the front, down its arm, then the same at the back. */
function inOrder(rows: readonly Row[]): Spot[] {
  const spots = rows.map(([muscle, limb, side, x, y]) => ({ muscle, limb, place: { side, x, y }, isArm: limb === 'upper' && x > ARM }))
  const rank = ({ place, isArm }: (typeof spots)[number]) => (place.side === 'front' ? 0 : 2) + (isArm ? 1 : 0)
  return spots
    .toSorted((a, b) => rank(a) - rank(b) || a.place.y - b.place.y)
    .map((spot, index) => ({ ...spot, number: index + 1 }))
}

export const CHAINS: readonly Chain[] = LISTS.map(({ id, plane, spots }) => ({ id, plane, spots: inOrder(spots) }))

/** The lines that join the spots of one side: down the trunk and the leg, down the arm, and from the arm to the nearest spot of the trunk. */
export function linesOf(spots: readonly Spot[]): BodyPlace[][] {
  const arm = spots.filter(({ isArm }) => isArm).map(({ place }) => place)
  const trunk = spots.filter(({ isArm }) => !isArm).map(({ place }) => place)
  const top = arm[0]
  const away = (place: BodyPlace) => Math.hypot(place.x - top!.x, place.y - top!.y)
  const near = top && trunk.toSorted((a, b) => away(a) - away(b))[0]
  return [arm, trunk, top && near ? [top, near] : []].filter((line) => line.length > 1)
}
