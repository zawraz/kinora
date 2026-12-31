import { ConvexError, v, type Infer } from 'convex/values'
import type { Doc, Id } from './_generated/dataModel'
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server'
import { activeCoaching } from './model/coachings'
import { checkCycle, DEFAULT_CYCLE, stepsOf, vCycle } from './model/cycles'
import { checkDate } from './model/dates'
import {
  activate,
  activeProgram,
  checkNewCycle,
  copyTrainings,
  countTrainings,
  currentProgram,
  deletePrepared,
  ensureProgram,
  fitTrainings,
  programFor,
  requirePlan,
  trainingsIn,
  trainingsInStep,
  trainingsOf,
  vPlanOf,
} from './model/programs'
import { notify } from './model/notifications'
import { addChange, forgetChange } from './model/planChanges'
import { showTrainings, vShownTraining, vStep } from './model/shownTrainings'
import { currentStep, finishedSteps } from './model/steps'
import { levelTestsOf, vLevelTests } from './model/tests'
import { isSame, planCycle, planned, touch } from './model/unsaved'
import { checkName, preparedProgram, requirePrepared, requireTrainingClient, trainingClient } from './model/trainings'
import { currentUser, requireCoach } from './model/users'

/** They bound what the list of templates loads. */
export const MAX_TEMPLATES = 100

/** The newest of a client's earlier plans; older ones are rarely worth going back to. */
const MAX_EARLIER = 20

const vText = v.union(v.string(), v.null())

/** Enough to choose a plan by; `trainings` are their names. */
const vSummary = v.object({ id: v.id('programs'), name: vText, cycle: vCycle, trainings: v.array(v.string()) })

const summaryOf = async (ctx: QueryCtx, { _id, name, cycle }: Doc<'programs'>) => ({
  id: _id,
  name: name ?? null,
  cycle,
  // Those of a periodized plan come back every week.
  trainings: [...new Set((await trainingsOf(ctx, _id)).map((training) => training.name))],
})

/** The signed-in coach's templates, oldest first; empty for anyone else. */
export const templates = query({
  args: {},
  returns: v.array(vSummary),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    if (user?.role !== 'coach') return []
    const programs = await ctx.db
      .query('programs')
      .withIndex('by_coachId_and_state', (q) => q.eq('coachId', user._id).eq('state', 'template'))
      .take(MAX_TEMPLATES)
    return await Promise.all(
      programs.map((program) => summaryOf(ctx, program)),
    )
  },
})

/** The plans a client has had before, newest first, for their coach to use again; empty for anyone else. */
export const earlier = query({
  args: { clientId: v.id('users') },
  returns: v.array(vSummary.extend({ startedOn: vText })),
  handler: async (ctx, { clientId }) => {
    if ((await trainingClient(ctx, clientId))?.viewer !== 'coach') return []
    const programs = await ctx.db
      .query('programs')
      .withIndex('by_clientId_and_state', (q) => q.eq('clientId', clientId).eq('state', 'ended'))
      .order('desc')
      .take(MAX_EARLIER)
    return await Promise.all(
      programs.map(async (program) => ({ ...(await summaryOf(ctx, program)), startedOn: program.startedOn ?? null })),
    )
  },
})

/**
 * A plan being prepared, for its coach only; null for anyone else, and once a client follows it. The
 * id comes from the page's address, so it may be anything.
 */
export const prepared = query({
  args: {
    id: v.string(),
    /** The step to show; the first one when missing or gone. */
    step: v.optional(v.string()),
  },
  returns: v.union(
    v.null(),
    v.object({
      id: v.id('programs'),
      state: v.union(v.literal('template'), v.literal('draft'), v.literal('next')),
      name: vText,
      /** Who it is for; null on a template. */
      client: v.union(v.null(), v.object({ id: v.id('users'), name: vText })),
      /** Whether that client still has something to do in the plan they have now. */
      isClientBusy: v.boolean(),
      cycle: vCycle,
      steps: v.array(vStep),
      /** The step whose trainings are here. */
      shown: v.string(),
      trainings: v.array(vShownTraining),
      /** What the client's latest tests say about each level. */
      tests: vLevelTests,
    }),
  ),
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId('programs', args.id)
    const program = id && (await preparedProgram(ctx, id))
    if (!program || program.state === 'active' || program.state === 'ended') return null
    const { _id, state, name, cycle, clientId, coachId } = program
    const client = clientId && (await ctx.db.get('users', clientId))
    const coaching = clientId && (await activeCoaching(ctx, clientId))
    const steps = stepsOf(cycle)
    const shown = steps.find((step) => step === args.step) ?? steps[0]!
    const counts = countTrainings(cycle, await trainingsOf(ctx, _id))
    const now = clientId ? await activeProgram(ctx, clientId) : null
    return {
      id: _id,
      state,
      name: name ?? null,
      client: client ? { id: client._id, name: (coaching && coaching.name) ?? client.name ?? null } : null,
      isClientBusy:
        clientId !== undefined &&
        (now === null || currentStep(now.cycle, await finishedSteps(ctx, now._id)) !== null) &&
        (await trainingsIn(ctx, clientId, now)).length > 0,
      cycle,
      steps: steps.map((key) => ({ key, finishedOn: null, trainings: counts.get(key)! })),
      shown,
      trainings: await showTrainings(ctx, await trainingsInStep(ctx, program, shown), { clientId, coachId }),
      tests: clientId ? await levelTestsOf(ctx, clientId) : {},
    }
  },
})

/** Sets how a plan is spread over time. Steps the client has begun must stay. */
export const setCycle = mutation({
  args: { plan: vPlanOf, cycle: vCycle },
  returns: v.null(),
  handler: async (ctx, args) => {
    const { _id: programId, cycle: before } = await requirePlan(ctx, args.plan)
    // What the client has begun is in the cycle they have.
    const program = (await ctx.db.get('programs', programId))!
    const cycle = checkCycle(args.cycle)
    await checkNewCycle(ctx, program, cycle)
    if (program.state === 'active') {
      if (isSame(cycle, before)) return null
      await planCycle(ctx, program, cycle)
      await touch(ctx, programId, (await requireCoach(ctx))._id)
      return null
    }
    await fitTrainings(ctx, program, cycle)
    await ctx.db.patch('programs', programId, { cycle })
    return null
  },
})

export const createTemplate = mutation({
  args: { name: v.string() },
  returns: v.id('programs'),
  handler: async (ctx, { name }) => {
    const { _id: coachId } = await requireCoach(ctx)
    const others = await ctx.db
      .query('programs')
      .withIndex('by_coachId_and_state', (q) => q.eq('coachId', coachId).eq('state', 'template'))
      .take(MAX_TEMPLATES)
    if (others.length >= MAX_TEMPLATES) throw new ConvexError({ code: 'TOO_MANY_TEMPLATES' })
    return await ctx.db.insert('programs', { coachId, state: 'template', name: checkName(name), cycle: DEFAULT_CYCLE })
  },
})

/** Renames a plan being prepared. */
export const rename = mutation({
  args: { id: v.id('programs'), name: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, name }) => {
    await requirePrepared(ctx, id)
    await ctx.db.patch('programs', id, { name: checkName(name) })
    return null
  },
})

/** Deletes a template, a draft or the next plan for good. Plans made from a template stay. */
export const remove = mutation({
  args: { id: v.id('programs') },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const { clientId } = await requirePrepared(ctx, id)
    if (clientId) await forgetChange(ctx, clientId, id)
    await deletePrepared(ctx, id)
    return null
  },
})

/** What a new plan starts from: nothing, one of the coach's templates or this client's earlier plans, or the plan one of their clients has now. */
const vFrom = v.union(
  v.object({ kind: v.literal('scratch') }),
  v.object({ kind: v.literal('plan'), id: v.id('programs') }),
  v.object({ kind: v.literal('client'), clientId: v.id('users') }),
)

/** The plan to copy, when the signed-in coach may use it for this client. */
async function requireSource(
  ctx: MutationCtx,
  clientId: Id<'users'>,
  from: Infer<typeof vFrom>,
): Promise<Doc<'programs'> | null> {
  if (from.kind === 'scratch') return null
  if (from.kind === 'plan') {
    const plan = await ctx.db.get('programs', from.id)
    // The client's own history, which the coach may see.
    if (plan?.state === 'ended' && plan.clientId === clientId) return plan
    const template = await requirePrepared(ctx, from.id)
    if (template.state !== 'template') throw new ConvexError({ code: 'PLAN_NOT_FOUND' })
    return template
  }
  if (from.clientId !== clientId) await requireTrainingClient(ctx, from.clientId, 'changePlan')
  return await ensureProgram(ctx, from.clientId)
}

/**
 * Starts a draft for a client, usually as a copy. The client doesn't see it until it is confirmed.
 * What the client has now makes their next cycle.
 */
export const prepare = mutation({
  args: { clientId: v.id('users'), from: vFrom },
  returns: v.id('programs'),
  handler: async (ctx, { clientId, from }) => {
    await requireTrainingClient(ctx, clientId, 'changePlan')
    const { _id: coachId } = await requireCoach(ctx)
    const source = await requireSource(ctx, clientId, from)
    const draft = await programFor(ctx, clientId, 'draft')
    if (draft?.coachId === coachId) throw new ConvexError({ code: 'DRAFT_EXISTS' })
    // Left by a coach the client no longer has.
    if (draft) await deletePrepared(ctx, draft._id)
    const isSameClient = source?.clientId === clientId
    const id = await ctx.db.insert('programs', {
      clientId,
      coachId,
      state: 'draft',
      name: source?.name,
      cycle: source ? planned(source).cycle : DEFAULT_CYCLE,
      continues: isSameClient ? source._id : undefined,
    })
    if (source) await copyTrainings(ctx, { from: source._id, to: id, coachId, isSameClient })
    return id
  },
})

/**
 * Gives a prepared plan to its client: now, in place of the one they have, or `after` it. Without
 * anything left to do in the old one it starts now either way.
 */
export const confirm = mutation({
  args: { id: v.id('programs'), start: v.union(v.literal('now'), v.literal('after')), today: v.string() },
  returns: v.null(),
  handler: async (ctx, { id, start, today }) => {
    const program = await requirePrepared(ctx, id)
    const { clientId } = program
    if (!clientId) throw new ConvexError({ code: 'PLAN_NOT_FOUND' })
    if ((await trainingsOf(ctx, id)).length === 0) throw new ConvexError({ code: 'PLAN_EMPTY' })
    const old = await currentProgram(ctx, clientId)
    const isOver = !old || currentStep(old.cycle, await finishedSteps(ctx, old._id)) === null
    if (start === 'now' || isOver) {
      await activate(ctx, clientId, program, checkDate(today))
      // One for `after` is no news yet: the client doesn't see it before it starts.
      await notify(ctx, clientId, 'plan', '/')
      return null
    }
    const waiting = await programFor(ctx, clientId, 'next')
    if (waiting && waiting._id !== id) {
      await forgetChange(ctx, clientId, waiting._id)
      await deletePrepared(ctx, waiting._id)
    }
    await ctx.db.patch('programs', id, { state: 'next' })
    await addChange(ctx, clientId, { kind: 'added', what: 'nextPlan', name: program.name ?? '', subject: id })
    return null
  },
})
