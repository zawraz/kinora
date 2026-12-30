import { ConvexError, v, type Infer } from 'convex/values'
import type { Doc, Id } from '../_generated/dataModel'
import type { QueryCtx } from '../_generated/server'
import { MAX_COMMENT } from './comments'
import { addDays, weekStart } from './dates'
import { checkText } from './trainings'

/**
 * The answers of a weekly report. The choices go from the worst to the best, which is also how they
 * are compared and drawn. Sleep is in hours a night, water in litres a day.
 */
export const vReportAnswers = v.object({
  wellbeing: v.union(v.literal('bad'), v.literal('soSo'), v.literal('good'), v.literal('great')),
  recovery: v.union(v.literal('notAtAll'), v.literal('partly'), v.literal('mostly'), v.literal('fully')),
  sleepDuration: v.number(),
  sleepQuality: v.union(v.literal('insomnia'), v.literal('wokeUp'), v.literal('deep')),
  diet: v.union(v.literal('largeDeviations'), v.literal('smallDeviations'), v.literal('fullDiet')),
  water: v.number(),
  digestion: v.union(v.literal('muchTrouble'), v.literal('someTrouble'), v.literal('fine')),
})
export type ReportAnswers = Infer<typeof vReportAnswers>
export type AnswerName = keyof ReportAnswers

/** The answers that are numbers set on a ruler, and those that are chosen. */
export type MeasuredAnswer = 'sleepDuration' | 'water'
export type ChosenAnswer = Exclude<AnswerName, MeasuredAnswer>
export type Choice = ReportAnswers[ChosenAnswer]

export const vAnswerName = v.union(
  v.literal('wellbeing'),
  v.literal('recovery'),
  v.literal('sleepDuration'),
  v.literal('sleepQuality'),
  v.literal('diet'),
  v.literal('water'),
  v.literal('digestion'),
)

/** The answers by topic, in the order they are asked and read. */
export const REPORT_TOPICS = [
  { topic: 'fitness', answers: ['wellbeing', 'recovery'] },
  { topic: 'sleep', answers: ['sleepDuration', 'sleepQuality'] },
  { topic: 'diet', answers: ['diet', 'water', 'digestion'] },
] as const satisfies { topic: string; answers: AnswerName[] }[]
export type ReportTopic = (typeof REPORT_TOPICS)[number]['topic']
export const ANSWER_NAMES: readonly AnswerName[] = REPORT_TOPICS.flatMap(({ answers }): readonly AnswerName[] => answers)

const { fields } = vReportAnswers
/** What can be chosen, from the worst to the best. */
export const CHOICES = {
  wellbeing: fields.wellbeing.members.map(({ value }) => value),
  recovery: fields.recovery.members.map(({ value }) => value),
  sleepQuality: fields.sleepQuality.members.map(({ value }) => value),
  diet: fields.diet.members.map(({ value }) => value),
  digestion: fields.digestion.members.map(({ value }) => value),
} satisfies Record<ChosenAnswer, Choice[]>

/** The most that can be entered; nobody sleeps or drinks less than nothing. */
export const MAX_MEASURED: Record<MeasuredAnswer, number> = { sleepDuration: 16, water: 10 }
export const MAX_DETAILS = 200
/** Ten years of reports: far more than a screen will have to show. */
export const MAX_REPORTS = 520

export const isMeasured = (name: AnswerName): name is MeasuredAnswer => Object.hasOwn(MAX_MEASURED, name)

/** How good an answer is, to compare it with another one of the same question: more is better. */
export function scoreOf(name: AnswerName, answers: ReportAnswers): number {
  const answer = answers[name]
  return isMeasured(name) ? (answer as number) : (CHOICES[name] as Choice[]).indexOf(answer as Choice)
}

export const vAnswerChange = v.union(v.literal('worse'), v.literal('better'))
export type AnswerChanges = Partial<Record<AnswerName, Infer<typeof vAnswerChange>>>

/** Which answers got worse or better since the report of the week before; those that stayed are left out. */
export function changesOf(now: ReportAnswers, before: ReportAnswers): AnswerChanges {
  return Object.fromEntries(
    ANSWER_NAMES.flatMap((name) => {
      const by = scoreOf(name, now) - scoreOf(name, before)
      return by === 0 ? [] : [[name, by < 0 ? 'worse' : 'better']]
    }),
  )
}

/** The answers that got worse, in the order of the report. */
export const worseOf = (changes: AnswerChanges) => ANSWER_NAMES.filter((name) => changes[name] === 'worse')

/**
 * The answers a coach should look at: those that got worse, then those that are still the worst
 * there is to choose. A number has no worst, so it is here only when it got worse.
 */
export function problemsOf(answers: ReportAnswers, changes: AnswerChanges): AnswerName[] {
  const stillBad = ANSWER_NAMES.filter((name) => !isMeasured(name) && !changes[name] && scoreOf(name, answers) === 0)
  return [...worseOf(changes), ...stillBad]
}

/** The two answers a client's card shows: the problems first, and what is left goes to fitness. */
export function cardAnswers(answers: ReportAnswers, changes: AnswerChanges): AnswerName[] {
  return [...new Set([...problemsOf(answers, changes), ...REPORT_TOPICS[0].answers])].slice(0, 2)
}

/**
 * The week, by its Monday, whose report is open on a day: from that week's Sunday to the end of the
 * Wednesday after it. Null on the other days.
 */
export function openWeek(day: string): string | null {
  const monday = weekStart(day)
  if (day === addDays(monday, 6)) return monday
  return day <= addDays(monday, 2) ? addDays(monday, -7) : null
}

/** The furthest that clocks are from UTC, in minutes. */
const MAX_UTC_OFFSET = { behind: -12 * 60, ahead: 14 * 60 }

/** How many minutes someone's clock is ahead of UTC, as their browser says. */
export function checkUtcOffset(utcOffset: number): number {
  if (!Number.isInteger(utcOffset) || utcOffset < MAX_UTC_OFFSET.behind || utcOffset > MAX_UTC_OFFSET.ahead) {
    throw new ConvexError({ code: 'INVALID_UTC_OFFSET' })
  }
  return utcOffset
}

/** The day it is at a moment for someone whose clock is so many minutes ahead of UTC. */
export function dayAt(time: number, utcOffset: number): string {
  return new Date(time + checkUtcOffset(utcOffset) * 60_000).toISOString().slice(0, 10)
}

/** When clients are told that the report is due: on Sunday, by their own clock. */
const TOLD_AT_HOUR = 18

/**
 * Whose clocks are at that hour of a Sunday, from its first minute to its last, at a moment: those from
 * `from` up to, but not with, `to` minutes ahead of UTC. `weekStart` is the week to report. Null while
 * it is that hour nowhere.
 */
export function toldAt(time: number): { weekStart: string; from: number; to: number } | null {
  const monday = weekStart(dayAt(time, 0))
  // Where it is still Sunday, or already is, UTC may be a day away.
  for (const week of [addDays(monday, -7), monday]) {
    const from = (Date.parse(`${addDays(week, 6)}T${TOLD_AT_HOUR}:00:00Z`) - time) / 60_000
    if (from + 60 > MAX_UTC_OFFSET.behind && from <= MAX_UTC_OFFSET.ahead) return { weekStart: week, from, to: from + 60 }
  }
  return null
}

/** The client's report of a week, by its Monday. */
export async function reportOf(ctx: QueryCtx, clientId: Id<'users'>, week: string): Promise<Doc<'reports'> | null> {
  return await ctx.db
    .query('reports')
    .withIndex('by_clientId_and_weekStart', (q) => q.eq('clientId', clientId).eq('weekStart', week))
    .unique()
}

/** A report counts until two weeks after its week ended: this many days from its Monday to the last week that shows it. */
const REPORT_SHOWN_DAYS = 14

/**
 * The client's newest report that still counts in the week that began on `week`, with what changed in
 * it since the week directly before; nothing changed when that week has no report. Null when there is
 * none, or only an old one.
 */
export async function newestReport(
  ctx: QueryCtx,
  clientId: Id<'users'>,
  week: string,
): Promise<{ report: Doc<'reports'>; changes: AnswerChanges } | null> {
  const report = await ctx.db
    .query('reports')
    .withIndex('by_clientId_and_weekStart', (q) => q.eq('clientId', clientId).gte('weekStart', addDays(week, -REPORT_SHOWN_DAYS)))
    .order('desc')
    .first()
  if (!report) return null
  const before = await reportOf(ctx, clientId, addDays(report.weekStart, -7))
  return { report, changes: before ? changesOf(report.answers, before.answers) : {} }
}

export function checkAnswers(answers: ReportAnswers): ReportAnswers {
  const checked = (name: MeasuredAnswer) => {
    const value = answers[name]
    if (!Number.isFinite(value) || value < 0 || value > MAX_MEASURED[name]) throw new ConvexError({ code: 'INVALID_ANSWER' })
    return Number(value.toFixed(2))
  }
  return { ...answers, sleepDuration: checked('sleepDuration'), water: checked('water') }
}

/** A comment as it is stored: missing when nothing was written. */
export const checkRemark = (text: string) => checkText(text, MAX_COMMENT) || undefined
export const checkDetails = (text: string) => checkText(text, MAX_DETAILS) || undefined
