import type { FunctionReturnType } from 'convex/server'
import type { api } from '../../convex/_generated/api'
import type { Language } from '../i18n'
import { dayOf, formatPastDay, today } from './dates'

export type Recordings = NonNullable<FunctionReturnType<typeof api.recordings.ofExercise>>
export type Recording = Recordings['recordings'][number]
export type Places = NonNullable<Recordings['places']>

/** The day of a moment, such as "6 stycznia". */
export const formatDayOf = (time: number, language: Language) => formatPastDay(dayOf(time), today(), language)

/** How long a video is, such as "0:24". */
export function formatLength(seconds: number): string {
  const whole = Math.max(1, Math.round(seconds))
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`
}

/**
 * When the client can send a new one if they delete none: once so many have reached their date that
 * there are fewer than the limit. Null when there is room already.
 */
export function roomFrom(all: Pick<Recording, 'until'>[], limit: number | null): number | null {
  if (limit === null || all.length < limit) return null
  return all.map(({ until }) => until).sort((a, b) => a - b)[all.length - limit] ?? null
}
