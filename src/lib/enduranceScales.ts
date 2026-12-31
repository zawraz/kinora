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
export const COUNT: Scale = {
  step: 1,
  gap: 30,
  labelEvery: 1,
  longEvery: 1,
  further: [{ from: 20, step: 1, gap: 12, labelEvery: 5, longEvery: 5 }],
  min: 1,
  max: MAX_INTERVALS,
}
export const MINUTES: Scale = {
  step: 1,
  gap: 18,
  labelEvery: 5,
  longEvery: 5,
  further: [
    { from: 30, step: 5, gap: 18, labelEvery: 15, longEvery: 15 },
    { from: 120, step: 15, gap: 18, labelEvery: 60, longEvery: 60, midEvery: 30 },
  ],
  min: 0.25,
  max: MAX_PART_SECONDS / 60,
}
/** For intervals and the rests between them: a mark every 15 seconds at first. */
export const SHORT_MINUTES: Scale = {
  step: 0.25,
  gap: 18,
  labelEvery: 1,
  longEvery: 1,
  midEvery: 0.5,
  further: [
    { from: 3, step: 0.5, gap: 18, labelEvery: 1, longEvery: 1 },
    { from: 10, step: 1, gap: 18, labelEvery: 5, longEvery: 5 },
    { from: 30, step: 5, gap: 18, labelEvery: 15, longEvery: 15 },
  ],
  min: 0.25,
  max: MAX_REST_SECONDS / 60,
}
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
export const KM: Scale = {
  step: 0.1,
  gap: 14,
  labelEvery: 1,
  longEvery: 1,
  midEvery: 0.5,
  further: [
    { from: 10, step: 0.5, gap: 14, labelEvery: 2, longEvery: 2, midEvery: 1 },
    { from: 30, step: 1, gap: 14, labelEvery: 5, longEvery: 5 },
    { from: 100, step: 5, gap: 14, labelEvery: 20, longEvery: 20, midEvery: 10 },
  ],
  min: 0.1,
  max: MAX_METERS / 1000,
}
export const METERS: Scale = {
  step: 10,
  gap: 12,
  labelEvery: 100,
  longEvery: 100,
  midEvery: 50,
  further: [
    { from: 2000, step: 50, gap: 12, labelEvery: 500, longEvery: 500, midEvery: 250 },
    { from: 5000, step: 100, gap: 12, labelEvery: 1000, longEvery: 1000, midEvery: 500 },
    { from: 10000, step: 500, gap: 12, labelEvery: 5000, longEvery: 5000 },
  ],
  min: 10,
  max: MAX_METERS,
}

/** Where the buttons under that ruler move it, in minutes. */
export const USUAL_MINUTES = [15, 30, 45, 60, 90]
