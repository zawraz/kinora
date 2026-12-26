import { MAX_AMOUNT, MAX_KG } from '../../convex/model/trainings'
import type { Scale } from '../components/Ruler'

/**
 * How the rulers for sets are marked. Reps are far apart with a number each, as few sets go past 14;
 * weights go to half a kilo, and a minus is for assisted sets.
 */
export const REPS: Scale = { step: 1, gap: 30, labelEvery: 1, longEvery: 5, min: 1, max: MAX_AMOUNT }
export const SECONDS: Scale = { step: 5, gap: 12, labelEvery: 30, longEvery: 30, midEvery: 15, min: 5, max: MAX_AMOUNT }
export const KG: Scale = { step: 0.5, gap: 12, labelEvery: 10, longEvery: 10, midEvery: 5, min: -MAX_KG, max: MAX_KG }
