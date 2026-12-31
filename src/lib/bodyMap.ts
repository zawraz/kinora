import type { TFunction } from 'i18next'
import { FIGURE, MIDDLE } from '../../convex/model/bodyFigure'
import type { BodyPart } from '../../convex/model/bodyParts'

/** The other half of a figure is the mirror image of the first, which is the one at our right. */
export const MIRRORS = [undefined, `matrix(-1 0 0 1 ${2 * MIDDLE} 0)`]
export const VIEW = `${FIGURE.left} ${FIGURE.top} ${FIGURE.width} ${FIGURE.height}`

/** From untouched to 7 sets and more; the first is white, so every part has an outline. */
export const LEVELS = ['fill-white', 'fill-map-1', 'fill-map-2', 'fill-map-3'] as const

/** How strong a colour a number of sets gets. */
export const levelOf = (sets: number): (typeof LEVELS)[number] => LEVELS[sets < 1 ? 0 : sets < 4 ? 1 : sets < 7 ? 2 : 3]

/** The numbers behind a map for its label, such as "Chest: 3, Glutes: 5"; empty with nothing done. */
export const setsInWords = (bodyParts: { part: BodyPart; sets: number }[], t: TFunction): string =>
  bodyParts
    .filter(({ sets }) => sets > 0)
    .map(({ part, sets }) => `${t(`bodyParts.${part}`)}: ${sets}`)
    .join(', ')
