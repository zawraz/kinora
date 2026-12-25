import { ConvexError } from 'convex/values'

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * Days are kept as `YYYY-MM-DD`, the day where the person trained, so they sort as text and never
 * move with the time zone.
 */
export function checkDate(date: string): string {
  const time = Date.parse(`${date}T00:00:00Z`)
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== date) {
    throw new ConvexError({ code: 'INVALID_DATE' })
  }
  return date
}

/** The first day anything can be entered for: an earlier one is a slip, such as the year 26, which is kept as 0026. */
export const EARLIEST_DATE = '2000-01-01'

/** A day someone enters by hand. */
export function checkEnteredDate(date: string): string {
  if (checkDate(date) < EARLIEST_DATE) throw new ConvexError({ code: 'INVALID_DATE' })
  return date
}

/** How far ahead of UTC a day can begin. */
const EARLIEST_ZONE_MS = 14 * 60 * 60 * 1000

/** A day someone enters by hand that has come at least somewhere: where they are, only their own clock knows. */
export function checkPastDate(date: string): string {
  const latest = new Date(Date.now() + EARLIEST_ZONE_MS).toISOString().slice(0, 10)
  if (checkEnteredDate(date) > latest) throw new ConvexError({ code: 'INVALID_DATE' })
  return date
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${checkDate(date)}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
}

/** The Monday of a day's week. */
export function weekStart(date: string): string {
  return addDays(date, -((new Date(`${checkDate(date)}T00:00:00Z`).getUTCDay() + 6) % 7))
}
