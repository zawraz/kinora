import type { TFunction } from 'i18next'
import type { FunctionArgs, FunctionReturnType } from 'convex/server'
import type { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import { stepsOf, type Cycle } from '../../convex/model/cycles'
import type { PartDraft } from './partDrafts'
import type { ClientPage } from './progress'

/** What was filled in for the endurance in a strength training when the client's tests were opened from it. */
export type KeptEndurance = { trainingId: Id<'trainings'>; step: string; drafts: PartDraft[] }

/** Which plan is on screen: the one a client follows, or one the coach is preparing. */
export type PlanOf = FunctionArgs<typeof api.trainings.create>['plan']
export type PreparedPlan = NonNullable<FunctionReturnType<typeof api.programs.prepared>>

/** What the plan's cards need to know, whichever plan it is. */
export type PlanView = Pick<ClientPage, 'cycle' | 'steps' | 'current' | 'shown' | 'trainings' | 'viewer'> &
  Partial<Pick<ClientPage, 'paces' | 'tests' | 'unsaved'>> & {
    of: PlanOf
    /** Whose it is; null for a template. */
    client: { id: string; name: string | null } | null
  }

export const planOfClient = (page: ClientPage): PlanView => ({
  ...page,
  of: { clientId: page.id },
  client: { id: page.id, name: page.name },
})

/** Nobody has begun a plan that is being prepared, so it has no current step. */
export const planPrepared = ({ id, client, cycle, steps, shown, trainings, tests }: PreparedPlan): PlanView => ({
  of: { programId: id },
  cycle,
  steps,
  shown,
  trainings,
  client,
  tests,
  current: null,
  viewer: 'coach',
})

export const isPrepared = ({ of }: Pick<PlanView, 'of'>) => 'programId' in of

/** Whether the coach has changed it and not given the changes to the client yet. */
export const isUnsaved = ({ unsaved }: Pick<PlanView, 'unsaved'>) => !!unsaved

/** Whether there is anything in the plan, also when the week on screen is empty. */
export const hasTrainings = ({ steps }: Pick<PlanView, 'steps'>) => steps.some(({ trainings }) => trainings > 0)

/** How long a cycle is, in words. */
export const lengthOf = (cycle: Cycle, t: TFunction) =>
  t(cycle.kind === 'simple' ? 'cycle.rounds' : 'cycle.weeks', { number: stepsOf(cycle).length })

/**
 * What the summary is of, in words: this cycle or week of the plan, another one looked at, or the one the
 * client has just finished.
 */
export function stepTitle({ cycle, steps, current, shown, summary }: Pick<ClientPage, 'cycle' | 'steps' | 'current' | 'shown' | 'summary'>, t: TFunction) {
  if (summary) return t(`summary.title.${summary.kind}`, { number: summary.number, all: summary.all })
  if (shown === current) return t(`cycle.this.${cycle.kind}`)
  const place = steps.findIndex(({ key }) => key === shown)
  return t(cycle.kind === 'simple' ? 'cycle.round' : 'cycle.week', { number: place + 1, all: steps.length })
}
