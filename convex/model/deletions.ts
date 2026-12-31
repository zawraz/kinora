import { components } from '../_generated/api'
import type { Doc, Id, TableNames } from '../_generated/dataModel'
import type { MutationCtx } from '../_generated/server'
import { activeClients, activeCoaching } from './coachings'
import { devicesOf } from './notifications'
import { deleteRecording } from './recordings'

/*
 * Deleting an account. `beginDeletion` makes the person gone at once, in one transaction: without the row in
 * `users`, the sessions and the coachings, nobody gets to anything of theirs, though most rows are still
 * there. `deleteRows` then deletes those in steps, until a row in `deletions` says that nothing is left.
 *
 * What a person has doesn't depend on their role: an admin may have been a coach and a client. So both
 * sides are gone through for everyone. A new table needs its place here, which `convex/accounts.test.ts`
 * reminds of.
 */

/**
 * How many rows one step deletes. The largest ones, a coach's own exercises, have up to some 40 kB, so
 * together they stay well within what Convex lets one transaction read and write.
 */
export const ROWS_AT_ONCE = 200
/** How long without a step means that it has stopped, and doesn't only wait for its turn. */
export const STALLED_AFTER_MS = 10 * 60 * 1000
/** How old a deletion that isn't done has to be for the log: something is wrong with it. */
export const OVERDUE_AFTER_MS = 24 * 60 * 60 * 1000
/** The longest that Convex lets a token live, and so that a device can say which session it had. */
export const SESSIONS_KEPT_MS = 60 * 60 * 1000
/** Far more clients than one coach has; any others would lose them a moment later, in the first steps. */
const CLIENTS_AT_ONCE = 1000

/** Makes the person gone for everyone, themselves included, and leaves a note to delete their rows. */
export async function beginDeletion(ctx: MutationCtx, userId: Id<'users'>): Promise<void> {
  // The next sign-in with the same Google account finds no user, and so makes a new one.
  await ctx.runMutation(components.authGoogle.provider.deleteUser, { userId })
  const sessionIds = (await ctx.runQuery(components.auth.public.listSessions, { userId })).map(({ sessionId }) => sessionId)
  await ctx.runMutation(components.auth.public.revokeSessions, { sessionIds })
  for (const sessionId of sessionIds) await ctx.db.insert('endedSessions', { sessionId, userId })

  for (const { _id } of await activeClients(ctx, userId, CLIENTS_AT_ONCE)) await ctx.db.delete('coachings', _id)
  const coaching = await activeCoaching(ctx, userId)
  if (coaching) await ctx.db.delete('coachings', coaching._id)
  for await (const { _id } of ctx.db.query('invitations').withIndex('by_coachId', (q) => q.eq('coachId', userId))) {
    await ctx.db.delete('invitations', _id)
  }
  await ctx.db.delete('users', userId)
  await ctx.db.insert('deletions', { userId, steppedAt: Date.now() })
}

/** The note that someone's rows are still being deleted; null when there is nothing to do. */
export async function deletionOf(ctx: MutationCtx, userId: Id<'users'>): Promise<Doc<'deletions'> | null> {
  return await ctx.db
    .query('deletions')
    .withIndex('by_userId', (q) => q.eq('userId', userId))
    .unique()
}

type Rows<Row> = { take: (count: number) => Promise<Row[]> }

/** Does something with each row, as long as there is room left in the step. */
function stepOf(count: number) {
  let left = count
  return {
    each: async <Row>(rows: Rows<Row>, change: (row: Row) => Promise<unknown>) => {
      if (left <= 0) return
      for (const row of await rows.take(left)) {
        if (left <= 0) return
        left -= 1
        await change(row)
      }
    },
    /** False once there may be more rows than there was room for. */
    hasRoom: () => left > 0,
  }
}
type Step = ReturnType<typeof stepOf>

/**
 * Deletes some of the rows of someone who is gone, and says whether that was all of them. Each step looks
 * for what is still there, so one that comes twice does no harm.
 */
export async function deleteRows(ctx: MutationCtx, userId: Id<'users'>): Promise<boolean> {
  const step = stepOf(ROWS_AT_ONCE)
  await deleteAsClient(ctx, step, userId)
  await deleteAsCoach(ctx, step, userId)
  return step.hasRoom()
}

/** For `each`: deletes the row. */
const from =
  <Table extends TableNames>(ctx: MutationCtx, table: Table) =>
  ({ _id }: { _id: Id<Table> }) =>
    ctx.db.delete(table, _id)

/** Everything about a client, whoever wrote it. */
async function deleteAsClient(ctx: MutationCtx, step: Step, clientId: Id<'users'>): Promise<void> {
  const { db } = ctx
  const { each } = step
  // First of all, so that nothing more comes to a locked screen.
  await each(devicesOf(ctx, clientId), from(ctx, 'pushDevices'))
  // Then these, so that nobody can play one for long who still has its address.
  await each(db.query('recordings').withIndex('by_clientId', (q) => q.eq('clientId', clientId)), (recording) => deleteRecording(ctx, recording))
  // The general ones with their replies, and then what is about a training, with the plans.
  await each(db.query('comments').withIndex('by_clientId', (q) => q.eq('clientId', clientId)), from(ctx, 'comments'))
  await each(db.query('programs').withIndex('by_clientId_and_state', (q) => q.eq('clientId', clientId)), (program) => deletePlan(ctx, step, program))
  // Those from before there were programs.
  await each(db.query('trainings').withIndex('by_clientId_and_kind', (q) => q.eq('clientId', clientId)), (training) => deleteTraining(ctx, step, training))
  // Only clients write comments that aren't replies, so whatever is left of those is theirs too.
  await each(
    db.query('comments').withIndex('by_authorId_and_replyTo_and_settledAt', (q) => q.eq('authorId', clientId).eq('replyTo', undefined)),
    from(ctx, 'comments'),
  )
  await each(db.query('results').withIndex('by_clientId', (q) => q.eq('clientId', clientId)), from(ctx, 'results'))
  await each(db.query('enduranceResults').withIndex('by_clientId_and_date', (q) => q.eq('clientId', clientId)), from(ctx, 'enduranceResults'))
  await each(db.query('completions').withIndex('by_clientId_and_date', (q) => q.eq('clientId', clientId)), from(ctx, 'completions'))
  await each(db.query('skippedItems').withIndex('by_clientId', (q) => q.eq('clientId', clientId)), from(ctx, 'skippedItems'))
  await each(db.query('finishedSteps').withIndex('by_clientId', (q) => q.eq('clientId', clientId)), from(ctx, 'finishedSteps'))
  await each(db.query('reviews').withIndex('by_clientId', (q) => q.eq('clientId', clientId)), from(ctx, 'reviews'))
  await each(db.query('planChanges').withIndex('by_clientId_and_reviewId', (q) => q.eq('clientId', clientId)), from(ctx, 'planChanges'))
  await each(db.query('savedPlans').withIndex('by_clientId', (q) => q.eq('clientId', clientId)), from(ctx, 'savedPlans'))
  await each(db.query('reports').withIndex('by_clientId_and_weekStart', (q) => q.eq('clientId', clientId)), from(ctx, 'reports'))
  await each(db.query('goals').withIndex('by_clientId_and_reachedAt', (q) => q.eq('clientId', clientId)), from(ctx, 'goals'))
  await each(db.query('visits').withIndex('by_clientId_and_isPublic_and_date', (q) => q.eq('clientId', clientId)), from(ctx, 'visits'))
  await each(db.query('bodyPoints').withIndex('by_clientId_and_closedAt', (q) => q.eq('clientId', clientId)), from(ctx, 'bodyPoints'))
  await each(db.query('weights').withIndex('by_clientId_and_date', (q) => q.eq('clientId', clientId)), from(ctx, 'weights'))
  await each(db.query('sizes').withIndex('by_clientId_and_date', (q) => q.eq('clientId', clientId)), from(ctx, 'sizes'))
  await each(db.query('testResults').withIndex('by_clientId_and_test_and_date', (q) => q.eq('clientId', clientId)), from(ctx, 'testResults'))
  await each(db.query('clientTests').withIndex('by_clientId_and_takenOffAt', (q) => q.eq('clientId', clientId)), from(ctx, 'clientTests'))
  await each(db.query('maxResults').withIndex('by_clientId_and_date', (q) => q.eq('clientId', clientId)), from(ctx, 'maxResults'))
  await each(db.query('maxTests').withIndex('by_clientId', (q) => q.eq('clientId', clientId)), from(ctx, 'maxTests'))
  await each(db.query('coachings').withIndex('by_clientId_and_endedAt', (q) => q.eq('clientId', clientId)), from(ctx, 'coachings'))
}

/**
 * What a coach had for themselves. What their clients keep is only looked at, never changed: who wrote it
 * then points at nobody, which `authorOf` in model/users.ts tells.
 */
async function deleteAsCoach(ctx: MutationCtx, step: Step, coachId: Id<'users'>): Promise<void> {
  const { db } = ctx
  const { each } = step
  await each(db.query('coachings').withIndex('by_coachId_and_endedAt', (q) => q.eq('coachId', coachId)), from(ctx, 'coachings'))
  for (const state of ['template', 'draft'] as const) {
    await each(
      db.query('programs').withIndex('by_coachId_and_state', (q) => q.eq('coachId', coachId).eq('state', state)),
      (program) => deletePlan(ctx, step, program),
    )
  }
  await each(db.query('favorites').withIndex('by_coachId_and_exerciseId', (q) => q.eq('coachId', coachId)), from(ctx, 'favorites'))
  // Only after the templates and drafts, so that what still has one is a client's.
  await each(db.query('ownExercises').withIndex('by_coachId_and_endedAt', (q) => q.eq('coachId', coachId)), (own) => deleteOwn(ctx, own))
  await each(db.query('ownTests').withIndex('by_coachId', (q) => q.eq('coachId', coachId)), from(ctx, 'ownTests'))
  await each(db.query('notebookItems').withIndex('by_coachId_and_tickedAt', (q) => q.eq('coachId', coachId)), from(ctx, 'notebookItems'))
  await each(
    db.query('visits').withIndex('by_coachId_and_isPublic_and_next', (q) => q.eq('coachId', coachId).eq('isPublic', false)),
    from(ctx, 'visits'),
  )
  // The client keeps a public one, but "for next time" was only ever the coach's.
  await each(
    db.query('visits').withIndex('by_coachId_and_isPublic_and_next', (q) => q.eq('coachId', coachId).eq('isPublic', true).gt('next', undefined)),
    ({ _id }) => db.patch('visits', _id, { next: undefined }),
  )
  await each(db.query('billingGrants').withIndex('by_userId_and_endedAt', (q) => q.eq('userId', coachId)), from(ctx, 'billingGrants'))
}

/** Deletes a plan once all of its trainings are; until then it stays, to be found by the next step. */
async function deletePlan(ctx: MutationCtx, step: Step, { _id }: Doc<'programs'>): Promise<void> {
  await step.each(
    ctx.db.query('trainings').withIndex('by_programId_and_endedAt_and_microcycle', (q) => q.eq('programId', _id)),
    (training) => deleteTraining(ctx, step, training),
  )
  if (step.hasRoom()) await ctx.db.delete('programs', _id)
}

/** The same for a training, with its exercises and all comments about either. */
async function deleteTraining(ctx: MutationCtx, step: Step, { _id }: Doc<'trainings'>): Promise<void> {
  await step.each(
    ctx.db.query('comments').withIndex('by_trainingId_and_exerciseId_and_replyTo', (q) => q.eq('trainingId', _id)),
    from(ctx, 'comments'),
  )
  await step.each(
    ctx.db.query('exercises').withIndex('by_trainingId_and_endedAt', (q) => q.eq('trainingId', _id)),
    (exercise) => deleteExercise(ctx, exercise),
  )
  if (step.hasRoom()) await ctx.db.delete('trainings', _id)
}

/** Deletes an exercise of a training, and what `deleteOwn` has left for it when nothing else needs that. */
async function deleteExercise(ctx: MutationCtx, exercise: Doc<'exercises'>): Promise<void> {
  await ctx.db.delete('exercises', exercise._id)
  if (!('ownId' in exercise)) return
  const own = await ctx.db.get('ownExercises', exercise.ownId)
  if (own && own.coachId === undefined && !(await isInPlan(ctx, own._id))) await ctx.db.delete('ownExercises', own._id)
}

const isInPlan = async (ctx: MutationCtx, ownId: Id<'ownExercises'>) =>
  (await ctx.db
    .query('exercises')
    .withIndex('by_ownId', (q) => q.eq('ownId', ownId))
    .first()) !== null

/**
 * Deletes a coach's own exercise. Of one that is in a client's plan the muscles stay, without a coach or
 * anything they wrote: the client's results count towards them, as after any deleted exercise.
 */
async function deleteOwn(ctx: MutationCtx, { _id, primary, secondary }: Doc<'ownExercises'>): Promise<void> {
  if (!(await isInPlan(ctx, _id))) return await ctx.db.delete('ownExercises', _id)
  await ctx.db.replace('ownExercises', _id, {
    primary,
    secondary,
    endedAt: Date.now(),
    // The rest is the same for all of them.
    name: '',
    equipment: 'other',
    mechanic: 'compound',
    force: 'static',
    level: 'beginner',
    category: 'strength',
    instructions: [],
    images: [],
    videos: [],
  })
}
