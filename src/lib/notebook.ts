import { useQuery } from 'convex/react'
import { ConvexError } from 'convex/values'
import type { TFunction } from 'i18next'
import { useEffect, useState } from 'react'
import { api } from '../../convex/_generated/api'
import { addDays } from '../../convex/model/dates'
import { MAX_OPEN_ITEMS, type Deadline } from '../../convex/model/notebook'
import type { Language } from '../i18n'
import { dayOf } from './dates'

/** Why a change to the notebook failed, when trying again wouldn't help; null for anything else. */
export function notebookProblem(error: unknown, t: TFunction): string | null {
  const code = error instanceof ConvexError ? error.data?.code : undefined
  if (code === 'TOO_MANY_ITEMS') return t('notebook.tooMany', { number: MAX_OPEN_ITEMS })
  if (code === 'ITEM_NOT_FOUND') return t('notebook.gone')
  return null
}

const LOOK_EVERY_MS = 30_000

/** The time now, looked at often enough for deadlines. */
export function useNow(): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const look = () => setNow(Date.now())
    const timer = setInterval(look, LOOK_EVERY_MS)
    document.addEventListener('visibilitychange', look)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [])
  return now
}

/** How many of the signed-in coach's notes are due and not ticked off. */
export function useDueNotes(): number {
  const now = useNow()
  const items = useQuery(api.notebook.mine)?.items ?? []
  return items.filter(({ isTicked, deadline }) => !isTicked && deadline !== null && deadline.at <= now).length
}

/** A deadline as it is filled in: a day and an hour, either of which may be empty. */
export type DeadlineDraft = { day: string; hour: string }

const NOON = '12:00'

/** The moment that is filled in, by the clock here; null without a day. */
export function deadlineFrom({ day, hour }: DeadlineDraft): Deadline | null {
  const at = new Date(`${day}T${hour || NOON}`).getTime()
  return Number.isNaN(at) ? null : { at, hasHour: hour !== '' }
}

export function draftOf(deadline: Deadline): DeadlineDraft {
  const at = new Date(deadline.at)
  const pad = (value: number) => String(value).padStart(2, '0')
  return { day: dayOf(deadline.at), hour: deadline.hasHour ? `${pad(at.getHours())}:${pad(at.getMinutes())}` : '' }
}

/** Such as "tomorrow, 17:00" or "Fri, Jan 15". */
export function deadlineText({ at, hasHour }: Deadline, now: number, language: Language, t: TFunction): string {
  const day = dayOf(at)
  const near = [-1, 0, 1].find((days) => day === addDays(dayOf(now), days))
  const name =
    near !== undefined
      ? new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(near, 'day')
      : new Intl.DateTimeFormat(language, {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          ...(day.slice(0, 4) !== dayOf(now).slice(0, 4) && { year: 'numeric' }),
        }).format(at)
  return hasHour
    ? t('notebook.dayAt', { day: name, time: new Intl.DateTimeFormat(language, { hour: 'numeric', minute: '2-digit' }).format(at) })
    : name
}
