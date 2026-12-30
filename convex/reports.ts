import { ConvexError, v } from 'convex/values'
import { internal } from './_generated/api'
import { internalMutation, mutation, query } from './_generated/server'
import { activeCoaching } from './model/coachings'
import { checkDate } from './model/dates'
import { notify } from './model/notifications'
import {
  checkAnswers,
  checkDetails,
  checkRemark,
  dayAt,
  MAX_REPORTS,
  newestReport,
  openWeek,
  reportOf,
  toldAt,
  vAnswerName,
  vReportAnswers,
  worseOf,
} from './model/reports'
import { clientOf, clientOfCoach, requireTrainingClient } from './model/trainings'
import { currentUser, requireUser } from './model/users'

const vText = v.union(v.string(), v.null())

const vReport = v.object({
  /** The Monday of the week it is about. */
  weekStart: v.string(),
  /** The day it was first sent, where the client was, and the moment. */
  sentOn: v.string(),
  sentAt: v.number(),
  answers: vReportAnswers,
  digestionDetails: vText,
  remark: vText,
})

/**
 * A client's reports, oldest first, for them and their current coach; null for anyone else. What got
 * worse or better is only for the coach, so it isn't in here: see `newest` and `changesOf`.
 */
export const ofClient = query({
  args: { clientId: v.string() },
  returns: v.union(v.null(), v.object({ name: vText, reports: v.array(vReport) })),
  handler: async (ctx, args) => {
    const access = await clientOf(ctx, args.clientId)
    if (!access) return null
    const newestFirst = await ctx.db
      .query('reports')
      .withIndex('by_clientId_and_weekStart', (q) => q.eq('clientId', access.client._id))
      .order('desc')
      .take(MAX_REPORTS)
    return {
      name: access.client.name ?? null,
      reports: newestFirst.reverse().map(({ weekStart, sentOn, sentAt, answers, digestionDetails, remark }) => ({
        weekStart,
        sentOn,
        sentAt,
        answers,
        digestionDetails: digestionDetails ?? null,
        remark: remark ?? null,
      })),
    }
  },
})

/**
 * For the client's coach: the week of the newest report, and which answers got worse in it. Null when
 * there is none, or only one too old for the client's card. `weekStart` is the first day of the week
 * it is now.
 */
export const newest = query({
  args: { clientId: v.string(), weekStart: v.string() },
  returns: v.union(v.null(), v.object({ weekStart: v.string(), worse: v.array(vAnswerName) })),
  handler: async (ctx, args) => {
    const access = await clientOfCoach(ctx, args.clientId)
    if (!access) return null
    const newest = await newestReport(ctx, access.client._id, args.weekStart)
    if (!newest) return null
    const { report, changes } = newest
    return { weekStart: report.weekStart, worse: worseOf(changes) }
  },
})

/**
 * What the signed-in client needs to fill in the report of a week: the one already sent, and the
 * numbers of the last one before it, which the rulers start at. Null for anyone but a client.
 */
export const mine = query({
  args: { weekStart: v.string() },
  returns: v.union(
    v.null(),
    v.object({
      report: v.union(v.null(), vReport.pick('answers', 'digestionDetails', 'remark')),
      last: v.union(v.null(), vReportAnswers.pick('sleepDuration', 'water')),
    }),
  ),
  handler: async (ctx, { weekStart }) => {
    const user = await currentUser(ctx)
    if (user?.role !== 'client') return null
    const report = await reportOf(ctx, user._id, checkDate(weekStart))
    const last = await ctx.db
      .query('reports')
      .withIndex('by_clientId_and_weekStart', (q) => q.eq('clientId', user._id).lt('weekStart', weekStart))
      .order('desc')
      .first()
    return {
      report: report && {
        answers: report.answers,
        digestionDetails: report.digestionDetails ?? null,
        remark: report.remark ?? null,
      },
      last: last && { sleepDuration: last.answers.sleepDuration, water: last.answers.water },
    }
  },
})

/**
 * Sends the signed-in client's report of a week, or corrects the one they sent. The server's clock
 * decides whether that week's report is open; `utcOffset` says how many minutes the client's own
 * clock is ahead of UTC, so that the days begin and end where they are.
 */
export const save = mutation({
  args: {
    weekStart: v.string(),
    utcOffset: v.number(),
    answers: vReportAnswers,
    digestionDetails: v.optional(v.string()),
    remark: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, { weekStart, utcOffset, answers, digestionDetails = '', remark = '' }) => {
    const { _id: clientId } = await requireUser(ctx)
    await requireTrainingClient(ctx, clientId, 'fillReport')
    const now = Date.now()
    const today = dayAt(now, utcOffset)
    if (openWeek(today) !== weekStart) throw new ConvexError({ code: 'REPORT_CLOSED' })
    const fields = {
      answers: checkAnswers(answers),
      digestionDetails: answers.digestion === 'fine' ? undefined : checkDetails(digestionDetails),
      remark: checkRemark(remark),
    }
    const sent = await reportOf(ctx, clientId, weekStart)
    if (sent) await ctx.db.patch('reports', sent._id, fields)
    else await ctx.db.insert('reports', { clientId, weekStart, sentOn: today, sentAt: now, ...fields })
    return null
  },
})

const HOUR_MS = 60 * 60 * 1000
/** How many devices one transaction goes through. */
const DEVICES_AT_ONCE = 100

/**
 * Tells the clients for whom it is now Sunday, 18 o'clock, that their report is due, unless they have
 * sent it or have no coach to read it. Runs at every full hour, and each device is told by its own
 * clock. `hour` is that hour, in milliseconds, for the batches after the first.
 */
export const tellDue = internalMutation({
  args: { hour: v.optional(v.number()), cursor: v.union(v.string(), v.null()) },
  returns: v.null(),
  handler: async (ctx, { hour = Math.round(Date.now() / HOUR_MS) * HOUR_MS, cursor }) => {
    const told = toldAt(hour)
    if (!told) return null
    const { page, isDone, continueCursor } = await ctx.db
      .query('pushDevices')
      .withIndex('by_utcOffset', (q) => q.gte('utcOffset', told.from).lt('utcOffset', told.to))
      .paginate({ cursor, numItems: DEVICES_AT_ONCE })
    for (const { _id: deviceId, userId } of page) {
      const user = await ctx.db.get('users', userId)
      if (user?.role !== 'client' || !(await activeCoaching(ctx, userId))) continue
      if (!(await reportOf(ctx, userId, told.weekStart))) await notify(ctx, userId, 'report', '/report', deviceId)
    }
    if (!isDone) await ctx.scheduler.runAfter(0, internal.reports.tellDue, { hour, cursor: continueCursor })
    return null
  },
})
