import { addDays } from '../../convex/model/dates'
import type { Language } from '../i18n'

// Days are `YYYY-MM-DD` texts, as on the server. For display they are read as UTC, so that the time
// zone never moves them.
const toDate = (day: string) => new Date(`${day}T00:00:00Z`)

/** Today where the person is. */
export function today(now = new Date()): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

/** The Monday of a day's week. */
export function weekStart(day: string): string {
  return addDays(day, -((toDate(day).getUTCDay() + 6) % 7))
}

/** The position of a day on a time axis. */
export const dayTime = (day: string) => toDate(day).getTime()

const formatter = (language: Language, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(language, { timeZone: 'UTC', day: 'numeric', ...options })

/** Such as "21 gru". */
export const formatDay = (day: string, language: Language) => formatter(language, { month: 'short' }).format(toDate(day))

/** Such as "21 grudnia 2026". */
export const formatFullDay = (day: string, language: Language) =>
  formatter(language, { month: 'long', year: 'numeric' }).format(toDate(day))

/** A moment in milliseconds, in the person's own time zone, such as "21 grudnia 18:05". */
export const formatMoment = (time: number, language: Language) =>
  new Intl.DateTimeFormat(language, { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(time)

/** Such as "21–27 grudnia". */
export const formatWeek = (start: string, language: Language) =>
  formatter(language, { month: 'long' }).formatRange(toDate(start), toDate(addDays(start, 6)))
