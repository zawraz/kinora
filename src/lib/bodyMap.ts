import type { TFunction } from 'i18next'
import type { BodyPart } from '../../convex/model/bodyParts'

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
