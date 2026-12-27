import {
  MAX_INTERVALS,
  MAX_METERS,
  MAX_PART_SECONDS,
  MAX_PULSE,
  MAX_REST_SECONDS,
  MAX_TOTAL_SECONDS,
  MIN_PULSE,
} from '../../convex/model/endurance'
import type { Scale } from '../components/Ruler'
import { formatClock } from './endurance'

/** How the rulers for endurance are marked. Lengths are in minutes there, and whole seconds elsewhere. */
export const COUNT: Scale = { step: 1, gap: 30, labelEvery: 1, longEvery: 1, min: 1, max: MAX_INTERVALS }
export const MINUTES: Scale = { step: 1, gap: 18, labelEvery: 5, longEvery: 5, min: 0.25, max: MAX_PART_SECONDS / 60 }
/** For what is only a few minutes long, down to a quarter of one. */
export const SHORT_MINUTES: Scale = { step: 0.5, gap: 26, labelEvery: 1, longEvery: 1, min: 0.25, max: MAX_REST_SECONDS / 60 }
/** For how long something took: a mark every 5 seconds, a longer one with a number every 30. */
export const TOTAL_MINUTES: Scale = {
  step: 5 / 60,
  gap: 12,
  labelEvery: 0.5,
  longEvery: 0.5,
  pageBy: 5,
  isOnlySteps: true,
  labelOf: (minutes) => formatClock(Math.round(minutes * 60)),
  min: 0.25,
  max: MAX_TOTAL_SECONDS / 60,
}
export const PULSE: Scale = { step: 1, gap: 12, labelEvery: 5, longEvery: 5, min: MIN_PULSE, max: MAX_PULSE }
export const KM: Scale = { step: 0.1, gap: 14, labelEvery: 1, longEvery: 1, midEvery: 0.5, min: 0.1, max: MAX_METERS / 1000 }
export const METERS: Scale = { step: 10, gap: 12, labelEvery: 100, longEvery: 100, midEvery: 50, min: 10, max: MAX_METERS }
