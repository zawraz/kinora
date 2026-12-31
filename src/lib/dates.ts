import { addDays, weekStart } from '../../convex/model/dates'
import type { TFunction } from 'i18next'
import type { Language } from '../i18n'

// Days are `YYYY-MM-DD` texts, as on the server. For display they are read as UTC, so that the time
// zone never moves them.
const toDate = (day: string) => new Date(`${day}T00:00:00Z`)

/** Today where the person is. */
export function today(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export { weekStart }

/** How many minutes the person's clock is ahead of UTC, for the server to know what day it is for them. */
export const utcOffset = (now = new Date()) => 0 - now.getTimezoneOffset()

/** The position of a day on a time axis. */
export const dayTime = (day: string) => toDate(day).getTime()

const formatter = (language: Language, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(language, { timeZone: 'UTC', day: 'numeric', ...options })

/** Such as "21 gru". */
export const formatDay = (day: string, language: Language) => formatter(language, { month: 'short' }).format(toDate(day))

/** The same with the year once the day is a year ago or more, such as "21 gru 2025". */
export const formatShortPastDay = (day: string, today: string, language: Language) =>
  formatter(language, { month: 'short', ...(day > addDays(today, -365) ? {} : { year: 'numeric' }) }).format(toDate(day))

/** Such as "21 grudnia 2026". */
export const formatFullDay = (day: string, language: Language) =>
  formatter(language, { month: 'long', year: 'numeric' }).format(toDate(day))

/** Such as "21 grudnia", with the year once the day is a year ago or more. */
export const formatPastDay = (day: string, today: string, language: Language) =>
  day > addDays(today, -365) ? formatter(language, { month: 'long' }).format(toDate(day)) : formatFullDay(day, language)

/** The same for the days from one to another, such as "12–16 listopada"; one day alone when they are the same. */
export const formatPastDays = (from: string, to: string, today: string, language: Language) =>
  formatter(language, { month: 'long', ...(from > addDays(today, -365) ? {} : { year: 'numeric' }) }).formatRange(
    toDate(from),
    toDate(to),
  )

/** The day of a moment in milliseconds, where the person is. */
export const dayOf = (time: number) => today(new Date(time))

/** A moment in milliseconds, in the person's own time zone, such as "21 grudnia 18:05". */
export const formatMoment = (time: number, language: Language, hour: 'numeric' | '2-digit' = '2-digit') =>
  new Intl.DateTimeFormat(language, { day: 'numeric', month: 'long', hour, minute: '2-digit' }).format(time)

/** The same for one that is most likely recent, such as "wczoraj o 18:05". */
export function formatRecentMoment(time: number, language: Language, t: TFunction, now = Date.now()): string {
  const day = dayOf(time)
  const ago = day === dayOf(now) ? 0 : day === addDays(dayOf(now), -1) ? 1 : null
  if (ago === null) return formatMoment(time, language, 'numeric')
  return t('unsaved.dayAt', {
    day: new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(-ago, 'day'),
    time: new Intl.DateTimeFormat(language, { hour: 'numeric', minute: '2-digit' }).format(time),
  })
}

/** Such as "21–27 grudnia". */
export const formatWeek = (start: string, language: Language) =>
  formatter(language, { month: 'long' }).formatRange(toDate(start), toDate(addDays(start, 6)))
