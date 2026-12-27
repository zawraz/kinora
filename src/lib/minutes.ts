import type { TFunction } from 'i18next'
import type { Written } from '../components/Ruler'
import { formatClock } from './endurance'

/** As a ruler counts them: to 0.01, which is less than a second, so none is lost on the way. */
const inMinutes = (seconds: number) => Number((seconds / 60).toFixed(2))
const secondsOf = (minutes: number) => Math.round(minutes * 60)

const textOf = (minutes: number) => {
  const seconds = secondsOf(minutes)
  return seconds % 60 === 0 ? String(seconds / 60) : formatClock(seconds)
}

/** For a ruler that counts minutes: "7:34" for 7 minutes and 34 seconds, and "7" when there are none. */
export const minutesAndSeconds = (t: TFunction): Written => ({
  textOf,
  exact: (minutes) => secondsOf(minutes) / 60,
  read: (text) => {
    const [, minutes, seconds = '0'] = /^(\d+)(?::([0-5]\d))?$/.exec(text.trim()) ?? []
    return minutes === undefined ? NaN : inMinutes(Number(minutes) * 60 + Number(seconds))
  },
  near: (text) => parseInt(text, 10),
  // The number pad of a phone has no colon.
  tidy: (text) => text.replace(/[.,]/g, ':'),
  inWords: (value) => {
    const all = secondsOf(value)
    const [minutes, seconds] = [Math.floor(all / 60), all % 60]
    return [
      (minutes > 0 || seconds === 0) && t('workout.minutes', { count: minutes }),
      seconds > 0 && t('workout.seconds', { count: seconds }),
    ]
      .filter(Boolean)
      .join(' ')
  },
  refusal: t('workout.typeMinutes'),
  outOfReach: (min, max) => t('workout.minutesBetween', { from: textOf(min), to: textOf(max) }),
})
