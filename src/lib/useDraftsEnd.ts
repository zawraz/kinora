import { useQuery } from 'convex/react'
import { useEffect } from 'react'
import { api } from '../../convex/_generated/api'
import { MAX_CLIENTS_SHOWN } from '../../convex/model/coachings'
import { openWeek } from '../../convex/model/reports'
import type { Role } from '../../convex/model/roles'
import { forgetDeletionOfOthers } from './accountDeleted'
import { forgetClosedReports } from './reportDrafts'
import { forgetOfClients, forgetOfOthers, onUnsavedChange } from './unsaved'
import { useToday } from './useToday'

/**
 * Forgets the kept drafts that `me` can't get back to, on whatever screen they are: someone else's, those
 * of a client who is gone, and a report whose time is over. It goes only by what the server has answered.
 */
export function useDraftsEnd(me: { id: string; role: Role | null } | null | undefined) {
  const id = me?.id
  const isCoach = me?.role === 'coach'
  const clients = useQuery(api.coachings.clients, isCoach ? {} : 'skip')
  const week = openWeek(useToday())

  useEffect(() => {
    if (id === undefined) return
    forgetOfOthers(id)
    forgetDeletionOfOthers(id)
  }, [id])
  useEffect(() => forgetClosedReports(week), [week])
  useEffect(() => {
    // Of a full list nobody knows who else there is.
    if (!isCoach || !clients || clients.length >= MAX_CLIENTS_SHOWN) return
    // An admin's own ones wait for them to be a client again.
    const forget = () => forgetOfClients((client) => client !== id && !clients.some((each) => each.id === client))
    forget()
    // One whose saving fails for that reason comes back.
    return onUnsavedChange(forget)
  }, [id, isCoach, clients])
}
