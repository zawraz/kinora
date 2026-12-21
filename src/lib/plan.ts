import type { FunctionArgs, FunctionReturnType } from 'convex/server'
import type { api } from '../../convex/_generated/api'
import type { ClientPage } from './progress'

/** Which plan is on screen: the one a client follows, or one the coach is preparing. */
export type PlanOf = FunctionArgs<typeof api.trainings.create>['plan']
export type PreparedPlan = NonNullable<FunctionReturnType<typeof api.programs.prepared>>

/** What the plan's cards need to know, whichever plan it is. */
export type PlanView = Pick<ClientPage, 'cycle' | 'steps' | 'current' | 'trainings' | 'viewer'> & { of: PlanOf }

export const planOfClient = (page: ClientPage): PlanView => ({ ...page, of: { clientId: page.id } })

/** Nobody has begun a plan that is being prepared, so it has no current step. */
export const planPrepared = ({ id, cycle, steps, trainings }: PreparedPlan): PlanView => ({
  of: { programId: id },
  cycle,
  steps,
  trainings,
  current: null,
  viewer: 'coach',
})

export const isPrepared = ({ of }: Pick<PlanView, 'of'>) => 'programId' in of
