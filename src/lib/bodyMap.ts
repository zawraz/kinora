/** From untouched to 7 sets and more; the first is white, so every part has an outline. */
export const LEVELS = ['fill-white', 'fill-map-1', 'fill-map-2', 'fill-map-3'] as const

/** How strong a colour a number of sets gets. */
export const levelOf = (sets: number): (typeof LEVELS)[number] => LEVELS[sets < 1 ? 0 : sets < 4 ? 1 : sets < 7 ? 2 : 3]
