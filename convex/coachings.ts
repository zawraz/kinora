import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { activeCoaching, arrangedClients, clientNameFor, requireOwnClient } from './model/coachings'
import { cardRemarks } from './model/comments'
import { addDays, checkDate } from './model/dates'
import { checkName } from './model/trainings'
import { followedPlan, progressOf } from './model/programs'
import { cardAnswers, newestReport, vAnswerChange, vAnswerName, vReportAnswers } from './model/reports'
import { cardRecordings } from './model/recordings'
import { currentUser, requireCoach } from './model/users'

const vName = v.union(v.string(), v.null())

/** The signed-in coach's clients, in the coach's order, then the new ones; empty for anyone else. */
export const clients = query({
  args: {},
  returns: v.array(v.object({ id: v.id('users'), name: vName })),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    if (user?.role !== 'coach') return []
    const coachings = await arrangedClients(ctx, user._id)
    return await Promise.all(
      coachings.map(async (coaching) => ({ id: coaching.clientId, name: await clientNameFor(ctx, coaching) })),
    )
  },
})

/** Far more trainings than one person does in a week. */
const MAX_WEEK_COMPLETIONS = 50

/** What a client's card says of their newest report: the two answers it shows, and whether each changed. */
const vCardReport = v.object({
  weekStart: v.string(),
  answers: vReportAnswers,
  shown: v.array(v.object({ name: vAnswerName, change: v.union(vAnswerChange, v.null()) })),
})

/**
 * The signed-in coach's clients like `clients`, each with how they are doing. `weekStart` is the
 * first day of the week to count.
 */
export const board = query({
  args: { weekStart: v.string() },
  returns: v.array(
    v.object({
      id: v.id('users'),
      name: vName,
      hasPlan: v.boolean(),
      /** Whether the coach has changed it and not saved it. */
      isUnsaved: v.boolean(),
      /** The step the client is at, from 1; null after the last one. */
      step: v.union(v.number(), v.null()),
      steps: v.number(),
      /** Whether the client waits for trainings in the step they are at. */
      isStepEmpty: v.boolean(),
      isPeriodized: v.boolean(),
      /** The mesocycle the client is in; null without any, and after the last step. */
      mesocycle: v.union(v.string(), v.null()),
      /** Trainings in the whole cycle: completed, skipped, and how many there are. */
      completed: v.number(),
      skipped: v.number(),
      all: v.number(),
      completedThisWeek: v.number(),
      /** How many finished steps the coach hasn't reviewed. */
      toReview: v.number(),
      /** Each number only up to one past `MAX_CARD_REMARKS`; `newest` is the start of the newest new one. */
      remarks: v.object({ new: v.number(), current: v.number(), newest: v.union(v.string(), v.null()) }),
      /**
       * How many recordings the coach hasn't played, up to one past `MAX_CARD_RECORDINGS`, and the
       * exercise the newest one is of, with its week when each week of the plan has its own exercises.
       */
      recordings: v.object({
        new: v.number(),
        newest: v.union(v.null(), v.object({ exerciseId: v.id('exercises'), step: v.union(v.string(), v.null()) })),
      }),
      /** Null when there is no report, or only an old one. */
      report: v.union(vCardReport, v.null()),
    }),
  ),
  handler: async (ctx, { weekStart }) => {
    const user = await currentUser(ctx)
    if (user?.role !== 'coach') return []
    const from = checkDate(weekStart)
    return await Promise.all(
      (await arrangedClients(ctx, user._id)).map(async (coaching) => {
        const { clientId } = coaching
        const week = await ctx.db
          .query('completions')
          .withIndex('by_clientId_and_date', (q) => q.eq('clientId', clientId).gte('date', from).lt('date', addDays(from, 7)))
          .take(MAX_WEEK_COMPLETIONS)
        const newest = await newestReport(ctx, clientId, from)
        const plan = await followedPlan(ctx, clientId)
        return {
          id: clientId,
          name: await clientNameFor(ctx, coaching),
          ...(await progressOf(ctx, clientId, plan)),
          completedThisWeek: week.filter(({ isSkipped }) => !isSkipped).length,
          remarks: await cardRemarks(ctx, clientId),
          recordings: await cardRecordings(ctx, clientId, plan),
          report: newest && {
            weekStart: newest.report.weekStart,
            answers: newest.report.answers,
            shown: cardAnswers(newest.changes).map((name) => ({ name, change: newest.changes[name] ?? null })),
          },
        }
      }),
    )
  },
})

/**
 * Puts the signed-in coach's clients in this order. Anyone who isn't their client is ignored, and a
 * client left out, such as one who has just joined, comes after the others.
 */
export const arrange = mutation({
  args: { clientIds: v.array(v.id('users')) },
  returns: v.null(),
  handler: async (ctx, { clientIds }) => {
    const coach = await requireCoach(ctx)
    for (const { _id, clientId, position } of await arrangedClients(ctx, coach._id)) {
      const index = clientIds.indexOf(clientId)
      const next = index === -1 ? undefined : index
      if (next !== position) await ctx.db.patch('coachings', _id, { position: next })
    }
    return null
  },
})

/** Gives the signed-in coach's client a name that only the coach sees. */
export const rename = mutation({
  args: { clientId: v.id('users'), name: v.string() },
  returns: v.null(),
  handler: async (ctx, { clientId, name }) => {
    const coach = await requireCoach(ctx)
    const coaching = await requireOwnClient(ctx, coach._id, clientId)
    await ctx.db.patch('coachings', coaching._id, { name: checkName(name) })
    return null
  },
})

/**
 * Ends the signed-in coach's coaching of the client: they leave the coach's list. The client keeps
 * their account, plans and results, and can join again with the coach's link.
 */
export const end = mutation({
  args: { clientId: v.id('users') },
  returns: v.null(),
  handler: async (ctx, { clientId }) => {
    const coach = await requireCoach(ctx)
    const coaching = await requireOwnClient(ctx, coach._id, clientId)
    await ctx.db.patch('coachings', coaching._id, { endedAt: Date.now(), position: undefined })
    return null
  },
})

/** The signed-in client's coach; null when they have none. */
export const coach = query({
  args: {},
  returns: v.union(v.null(), v.object({ name: vName })),
  handler: async (ctx) => {
    const user = await currentUser(ctx)
    const coaching = user?.role === 'client' ? await activeCoaching(ctx, user._id) : null
    if (!coaching) return null
    return { name: (await ctx.db.get('users', coaching.coachId))?.name ?? null }
  },
})
