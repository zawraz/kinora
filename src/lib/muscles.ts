import type { TFunction } from 'i18next'
import { HALVES, SIDES, type Side } from '../../convex/model/bodyFigure'
import { BODY_PARTS, type BodyPart } from '../../convex/model/bodyParts'

/*
 * The muscles that the body map shows as a picture only: those on the surface, which are the body
 * parts of the exercise library, and the ones under them. None of them counts sets. Names and what
 * each one does are in src/i18n, under `muscles`.
 */

export const REGIONS = ['torso', 'arms', 'legs'] as const
export type Region = (typeof REGIONS)[number]

/** Our own simplified drawing, in the units of `bodyFigure`; like there, one half is drawn and the other is its mirror image. */
const DEEP = [
  { id: 'scalenes', side: 'front', region: 'torso', shape: 'M103 53 L108 52 L117 70 L109 72Z' },
  { id: 'pectoralisMinor', side: 'front', region: 'torso', shape: 'M131 83 L137 87 Q134 104 126 121 Q119 122 116 114 Q109 113 107 104 Q120 98 131 83Z' },
  { id: 'serratusAnterior', side: 'front', region: 'torso', shape: 'M138 100 L141 112 L138 148 L128 152 L131 144 L124 141 L129 135 L123 131 L130 124Z' },
  { id: 'transverseAbdominis', side: 'front', region: 'torso', shape: 'M102 134 L119 132 Q130 142 133 156 Q134 172 128 184 L116 190 L102 192Z' },
  { id: 'iliopsoas', side: 'front', region: 'torso', shape: 'M105 160 Q112 160 115 178 L130 190 Q134 200 124 212 L117 234 L111 232 L112 212 Q104 190 105 160Z' },
  { id: 'levatorScapulae', side: 'back', region: 'torso', shape: 'M104 50 L109 52 L117 80 L110 82Z' },
  { id: 'rhomboids', side: 'back', region: 'torso', shape: 'M103 78 L108 80 L120 92 L121 118 L103 104Z' },
  { id: 'multifidus', side: 'back', region: 'torso', shape: 'M101 108 L105 110 L107 160 L111 200 L101 206Z' },
  { id: 'erectorSpinae', side: 'back', region: 'torso', shape: 'M107 112 L114 122 Q119 150 117 172 L118 198 L112 200 L108 160Z' },
  { id: 'quadratusLumborum', side: 'back', region: 'torso', shape: 'M120 162 L131 158 L134 188 L120 194Z' },
  { id: 'subscapularis', side: 'front', region: 'arms', shape: 'M136 82 L148 88 L147 96 L138 98Z' },
  { id: 'brachialis', side: 'front', region: 'arms', shape: 'M148 128 Q156 130 161 128 Q165 146 160 160 Q153 158 150 148Z' },
  { id: 'supraspinatus', side: 'back', region: 'arms', shape: 'M120 81 Q134 76 150 83 L149 88 L121 89Z' },
  { id: 'infraspinatus', side: 'back', region: 'arms', shape: 'M123 91 L150 91 L150 97 L129 111Z' },
  { id: 'teresMinor', side: 'back', region: 'arms', shape: 'M131 112 L150 99 L152 104 L135 118Z' },
  { id: 'vastusIntermedius', side: 'front', region: 'legs', shape: 'M126 226 Q136 222 140 230 Q143 262 135 298 L128 298 Q122 260 126 226Z' },
  { id: 'gluteusMinimus', side: 'back', region: 'legs', shape: 'M131 201 Q142 200 145 209 L143 217 L130 212Z' },
  { id: 'gluteusMedius', side: 'back', region: 'legs', shape: 'M113 197 Q126 190 140 194 Q146 197 146 203 Q134 197 129 206 L127 212Z' },
  { id: 'piriformis', side: 'back', region: 'legs', shape: 'M104 210 L142 219 L141 225 L106 222Z' },
  { id: 'adductorMagnus', side: 'back', region: 'legs', shape: 'M104 234 L130 232 Q134 262 126 296 L120 296 Q108 266 104 234Z' },
  { id: 'popliteus', side: 'back', region: 'legs', shape: 'M121 304 L141 302 L139 314 L124 320Z' },
  { id: 'soleus', side: 'back', region: 'legs', shape: 'M134 320 L142 318 Q146 344 137 368 L133 388 L130 388 L131 360Z' },
  { id: 'tibialisPosterior', side: 'back', region: 'legs', shape: 'M122 324 L131 320 L128 360 L127 388 L123 388 Q117 350 122 324Z' },
] as const satisfies { id: string; side: Side; region: Region; shape: string }[]
export type DeepMuscle = (typeof DEEP)[number]['id']

const REGION_OF: Record<BodyPart, Region> = {
  neck: 'torso',
  traps: 'torso',
  chest: 'torso',
  abs: 'torso',
  lats: 'torso',
  middleBack: 'torso',
  lowerBack: 'torso',
  shoulders: 'arms',
  biceps: 'arms',
  triceps: 'arms',
  forearms: 'arms',
  glutes: 'legs',
  abductors: 'legs',
  adductors: 'legs',
  quads: 'legs',
  hamstrings: 'legs',
  calves: 'legs',
}

export type Layer = 'surface' | 'deep'
/** `sides` are where it can be seen; only a deep muscle has a `shape` of its own. */
export type LayerMuscle = { id: BodyPart | DeepMuscle; region: Region; sides: readonly Side[]; shape?: string }

export const LAYERS: Record<Layer, readonly LayerMuscle[]> = {
  surface: (Object.keys(REGION_OF) as BodyPart[]).map((part) => ({
    id: part,
    region: REGION_OF[part],
    sides: SIDES.filter((side) => HALVES[side].some((each) => each.part === part)),
  })),
  deep: DEEP.map(({ side, ...muscle }) => ({ ...muscle, sides: [side] })),
}

/** Muscles that only a chain names; see `chains.ts`. */
export type ChainMuscle =
  | 'neckFlexors'
  | 'frontShoulder'
  | 'bicepsAndBrachialis'
  | 'forearmFlexors'
  | 'rectusAbdominis'
  | 'rectusFemoris'
  | 'tibialisAnterior'
  | 'rearShoulder'
  | 'forearmExtensors'
  | 'gluteusMaximus'
  | 'obliques'
  | 'tensorFasciaeLatae'
  | 'peroneals'
  | 'upperTraps'
  | 'middleShoulder'
  | 'lowerChest'
  | 'gracilis'
  | 'teresMajor'
  | 'pronatorTeres'
  | 'externalOblique'
  | 'internalObliqueOtherSide'
  | 'supinator'

const isBodyPart = (id: string): id is BodyPart => (BODY_PARTS as readonly string[]).includes(id)

export const muscleName = (id: BodyPart | DeepMuscle | ChainMuscle, t: TFunction): string =>
  isBodyPart(id) ? t(`bodyParts.${id}`) : t(`muscles.names.${id}`)
