import type { TrainingColor } from '../../convex/model/trainings'

export const TRAINING_COLORS: Record<TrainingColor, string> = {
  a: 'bg-card-a',
  b: 'bg-card-b',
  c: 'bg-card-c',
}

/** Paler, for the cards further down a deck. */
export const TRAINING_TINTS: Record<TrainingColor, { near: string; far: string }> = {
  a: {
    near: 'bg-[color-mix(in_srgb,var(--color-card-a)_65%,white)]',
    far: 'bg-[color-mix(in_srgb,var(--color-card-a)_35%,white)]',
  },
  b: {
    near: 'bg-[color-mix(in_srgb,var(--color-card-b)_65%,white)]',
    far: 'bg-[color-mix(in_srgb,var(--color-card-b)_35%,white)]',
  },
  c: {
    near: 'bg-[color-mix(in_srgb,var(--color-card-c)_65%,white)]',
    far: 'bg-[color-mix(in_srgb,var(--color-card-c)_35%,white)]',
  },
}
