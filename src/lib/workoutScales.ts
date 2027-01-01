import { MAX_AMOUNT, MAX_KG, MAX_LEVEL, MIN_LEVEL } from '../../convex/model/trainings'
import type { Scale } from '../components/Ruler'

/**
 * How the rulers for sets are marked. Every rep counts, however many there are, but past 20 they are closer
 * together. Times are fine up to two minutes and coarser and coarser after that. Weights go to half a kilo,
 * and a minus is for assisted sets.
 */
export const REPS: Scale = {
  step: 1,
  gap: 30,
  labelEvery: 1,
  longEvery: 5,
  further: [{ from: 20, step: 1, gap: 12, labelEvery: 5, longEvery: 5 }],
  min: 1,
  max: MAX_AMOUNT,
}
export const SECONDS: Scale = {
  step: 5,
  gap: 12,
  labelEvery: 30,
  longEvery: 30,
  midEvery: 15,
  further: [
    { from: 120, step: 15, gap: 12, labelEvery: 60, longEvery: 60, midEvery: 30 },
    { from: 300, step: 30, gap: 12, labelEvery: 120, longEvery: 120, midEvery: 60 },
    { from: 600, step: 60, gap: 12, labelEvery: 300, longEvery: 300 },
  ],
  min: 5,
  max: MAX_AMOUNT,
}
/** A machine's resistance, as it counts it. */
export const LEVEL: Scale = { step: 1, gap: 30, labelEvery: 1, longEvery: 5, min: MIN_LEVEL, max: MAX_LEVEL }
export const KG: Scale = {
  step: 0.5,
  gap: 12,
  labelEvery: 10,
  longEvery: 10,
  midEvery: 5,
  min: -MAX_KG,
  max: MAX_KG,
}
