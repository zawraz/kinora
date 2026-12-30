import { useQuery } from 'convex/react'
import { ChartNoAxesCombined, ClipboardList, Dumbbell, Handshake, MessageCircle, PersonStanding, Ruler, Target, type LucideIcon } from 'lucide-react'
import { api } from '../../convex/_generated/api'
import { openWeek } from '../../convex/model/reports'
import { BODY, EARLIER_REPORTS, GOALS, MEASUREMENTS, partOf, REMARKS, TESTS, VISITS, type ClientPageName } from './path'
import { useToday } from './useToday'

export type Area = 'progress' | 'contact'
export const AREA_ICONS = { progress: ChartNoAxesCombined, contact: MessageCircle } satisfies Record<Area, LucideIcon>

/**
 * The pages of each area, in the order of their tabs, the same for a client and for their coach. `own`
 * is the client's own address of it; the coach's is `clientPath` with `page`.
 */
export const AREA_PAGES = {
  progress: [
    { page: 'measurements', own: MEASUREMENTS, label: 'area.measurements', icon: Ruler },
    { page: 'body', own: BODY, label: 'body.title', icon: PersonStanding },
    { page: 'tests', own: TESTS, label: 'tests.title', icon: Dumbbell },
    { page: 'goals', own: GOALS, label: 'goals.title', icon: Target },
  ],
  contact: [
    { page: 'remarks', own: REMARKS, label: 'remarks.title', icon: MessageCircle },
    { page: 'report', own: EARLIER_REPORTS, label: 'area.report', icon: ClipboardList },
    { page: 'visits', own: VISITS, label: 'visits.title', icon: Handshake },
  ],
} as const satisfies Record<Area, readonly { page: ClientPageName; own: string; label: string; icon: LucideIcon }[]>

export type AreaPage = (typeof AREA_PAGES)[Area][number]['page']
export const areaOf = (page: AreaPage) => partOf(page) as Area

/** Whether the signed-in client still has to send the week's report: only with a coach to read it, until it is sent or its time is over. */
export function useReportDue(): boolean {
  const week = openWeek(useToday())
  const coach = useQuery(api.coachings.coach)
  const mine = useQuery(api.reports.mine, week === null ? 'skip' : { weekStart: week })
  return !!coach && mine?.report === null
}
