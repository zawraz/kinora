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

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${checkDate(date)}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
}

/** The Monday of a day's week. */
export function weekStart(date: string): string {
  return addDays(date, -((new Date(`${checkDate(date)}T00:00:00Z`).getUTCDay() + 6) % 7))
}
