import type { ReportAnswers } from '../../convex/model/reports'
import { draftsBy } from './unsaved'

export type Entered = { answers: Partial<ReportAnswers>; digestionDetails: string; remark: string }
/** A report being filled in, the card it is at, and which sent version it began from, with what was in it. */
export type ReportDraft = Entered & { version: string; began: Entered; step: number }
const textOf = ({ answers, digestionDetails, remark }: Entered) =>
  JSON.stringify([Object.entries(answers).filter(([, answer]) => answer !== undefined).sort(), digestionDetails, remark])

/** Half-filled reports by client and week, so that a look at the earlier ones doesn't lose the answers. */
export const reportDrafts = draftsBy<string, ReportDraft>((draft) => textOf(draft) !== textOf(draft.began))
export const reportKey = (clientId: string, week: string) => `${clientId} ${week}`

/** Forgets the reports of every week but the one that is open, if any. */
export const forgetClosedReports = (week: string | null) =>
  reportDrafts.keepOnly((key) => week !== null && key.endsWith(` ${week}`))
