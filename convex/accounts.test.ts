import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, components, internal } from './_generated/api'
import type { Doc, Id, TableNames } from './_generated/dataModel'
import type { MutationCtx } from './_generated/server'
import { ROWS_AT_ONCE, SESSIONS_KEPT_MS, STALLED_AFTER_MS } from './model/deletions'
import schema from './schema'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

type Test = ReturnType<typeof setupTest>
const DAY = '2026-12-14'
const CYCLE = { kind: 'simple' as const, repeats: 4 }
const EXERCISE = { name: 'RDL', sets: 3, measure: 'reps' as const, target: '6–8', note: '', bodyParts: [] }
const PLAN = { sets: 3, measure: 'reps' as const, target: '8', note: '' }
const TRAITS = {
  equipment: 'barbell' as const,
  mechanic: 'compound' as const,
  force: 'push' as const,
  level: 'beginner' as const,
  category: 'strength' as const,
}
const TEST = { name: 'Bieg', how: 'Biegnij', measures: [{ what: 'reps' as const }], decides: { what: 'reps' as const, isLessBetter: false } }

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(Date.parse('2026-12-20T10:00:00Z'))
})
afterEach(() => vi.useRealTimers())

/** Every step that is scheduled. */
const runSteps = (t: Test) => t.finishAllScheduledFunctions(vi.runAllTimers)
/** The same, and what the hourly job does once the notes for the devices are old enough. */
async function finish(t: Test) {
  await runSteps(t)
  vi.setSystemTime(Date.now() + SESSIONS_KEPT_MS + 1000)
  await t.mutation(internal.accounts.resumeDeletions, {})
  await runSteps(t)
}
const tables = Object.keys(schema.tables) as TableNames[]

/** Every row of every table, by its id. */
const rowsOf = (t: Test) =>
  t.run(async (ctx) => {
    const all = new Map<string, { table: TableNames; row: Record<string, unknown> }>()
    for (const table of tables) for (const row of await ctx.db.query(table).collect()) all.set(row._id, { table, row })
    return Object.fromEntries(all)
  })
const filesOf = (t: Test) => t.run(async (ctx) => (await ctx.db.system.query('_storage').collect()).map(({ _id }) => _id))

/** Links a Google account to a user, as signing in does. */
const link = (t: Test, googleId: string, userId: string) =>
  t.run((ctx) => ctx.runMutation(components.authGoogle.provider._internal_dangerous_createAccount, { providerAccountId: googleId, userId }))
const linkedTo = (t: Test, googleId: string) =>
  t.run((ctx) => ctx.runQuery(components.authGoogle.provider.getUserIdByAccount, { providerAccountId: googleId }))
const sessionsOf = (t: Test, userId: string) => t.run((ctx) => ctx.runQuery(components.auth.public.listSessions, { userId }))

type Fate = 'deleted' | 'kept' | 'partly' | 'nobody’s'
/**
 * What happens to each table's rows when their client, or the coach who made them, deletes the account.
 * A new table needs a decision here, and then in `convex/model/deletions.ts`.
 */
const DECISIONS: Record<TableNames, { client: Fate; coach: Fate; why?: string }> = {
  users: { client: 'deleted', coach: 'deleted' },
  billingGrants: { client: 'deleted', coach: 'deleted' },
  invitations: { client: 'nobody’s', coach: 'deleted' },
  coachings: { client: 'deleted', coach: 'deleted' },
  programs: { client: 'deleted', coach: 'partly', why: 'templates and drafts go; what a client had, has or gets next stays' },
  finishedSteps: { client: 'deleted', coach: 'kept' },
  skippedItems: { client: 'deleted', coach: 'kept' },
  reviews: { client: 'deleted', coach: 'kept' },
  planChanges: { client: 'deleted', coach: 'kept' },
  savedPlans: { client: 'deleted', coach: 'kept' },
  trainings: { client: 'deleted', coach: 'partly', why: 'as their plan' },
  exercises: { client: 'deleted', coach: 'partly', why: 'as their plan' },
  pushDevices: { client: 'deleted', coach: 'nobody’s', why: 'only clients have them' },
  library: { client: 'nobody’s', coach: 'nobody’s' },
  ownExercises: { client: 'nobody’s', coach: 'partly', why: 'of one in a client’s plan only the muscles stay' },
  favorites: { client: 'nobody’s', coach: 'deleted' },
  results: { client: 'deleted', coach: 'kept' },
  enduranceResults: { client: 'deleted', coach: 'kept' },
  completions: { client: 'deleted', coach: 'kept' },
  comments: { client: 'deleted', coach: 'kept' },
  reports: { client: 'deleted', coach: 'kept' },
  goals: { client: 'deleted', coach: 'kept' },
  visits: { client: 'deleted', coach: 'partly', why: 'private ones go, and “for next time” of the public ones' },
  bodyPoints: { client: 'deleted', coach: 'kept' },
  weights: { client: 'deleted', coach: 'kept' },
  sizes: { client: 'deleted', coach: 'kept' },
  ownTests: { client: 'nobody’s', coach: 'deleted' },
  clientTests: { client: 'deleted', coach: 'kept' },
  testResults: { client: 'deleted', coach: 'kept' },
  maxTests: { client: 'deleted', coach: 'kept' },
  maxResults: { client: 'deleted', coach: 'kept' },
  recordings: { client: 'deleted', coach: 'kept' },
  recordingsSize: { client: 'nobody’s', coach: 'nobody’s', why: 'one number for all recordings' },
  notebookItems: { client: 'nobody’s', coach: 'deleted' },
  endedSessions: { client: 'nobody’s', coach: 'nobody’s', why: 'of a deleted account, for its other devices to know; deleted by the hourly job' },
  deletions: { client: 'nobody’s', coach: 'nobody’s', why: 'whose data is still being deleted; gone with the last of it' },
}

type Fields<Row> = Row extends unknown ? Omit<Row, '_id' | '_creationTime'> : never
/** Whose a row is, and what is left of it once its coach is gone: itself unless it says otherwise. */
type Owned = { client?: Id<'users'>; coach?: Id<'users'>; left?: null | Record<string, unknown> }

/**
 * Two coaches and two clients who have both been coached by each of them, with rows in every table for
 * every pair. Ola coaches Marek now and Jan coaches Ewa.
 */
async function world() {
  const t = setupTest()
  const ola = savingAtOnce(t, await signInAs(t, { name: 'Ola', role: 'coach' }))
  const jan = savingAtOnce(t, await signInAs(t, { name: 'Jan', role: 'coach' }))
  const marek = await signInAs(t, { name: 'Marek', role: 'client' })
  const ewa = await signInAs(t, { name: 'Ewa', role: 'client' })
  const owners = new Map<string, Owned>()
  const files = new Map<string, Id<'_storage'>[]>()
  const add = async <T extends TableNames>(ctx: MutationCtx, of: Owned, table: T, fields: Fields<Doc<T>>) => {
    const id = await ctx.db.insert(table, fields as never)
    owners.set(id, of)
    return id as Id<T>
  }

  for (const { userId } of [ola, jan, marek, ewa]) {
    owners.set(userId, { client: userId, coach: userId, left: null })
    await link(t, `google-${userId}`, userId)
  }
  for (const { userId } of [marek, ewa]) {
    await t.run((ctx) =>
      add(ctx, { client: userId }, 'pushDevices', { userId, endpoint: `https://fcm.googleapis.com/fcm/send/${userId}`, p256dh: 'k', auth: 'a', language: 'pl', utcOffset: 60 }),
    )
  }
  const libraryId = await t.run((ctx) =>
    add(ctx, {}, 'library', { ...TRAITS, name: 'Squat', primary: ['quads'], secondary: [], instructions: [], images: [], sourceId: 'Squat' }),
  )
  /** Of each coach, an exercise that clients have in their plans. */
  const usedOwn = new Map<string, Id<'ownExercises'>>()

  for (const { userId: coach } of [ola, jan]) {
    await t.run(async (ctx) => {
      const gone = { coach, left: null }
      await add(ctx, gone, 'billingGrants', { userId: coach, planId: 'pro' })
      await add(ctx, gone, 'billingGrants', { userId: coach, planId: 'pro', endedAt: 1 })
      await add(ctx, gone, 'invitations', { coachId: coach, code: `code-${coach}` })
      const own = { ...TRAITS, name: 'Wyciskanie', primary: ['chest' as const], secondary: ['triceps' as const], instructions: ['Pchaj'], images: ['https://example.com/a.jpg'], videos: ['https://example.com/v'] }
      const muscles = { primary: own.primary, secondary: own.secondary }
      const used = await add(ctx, { coach, left: muscles }, 'ownExercises', { coachId: coach, ...own })
      usedOwn.set(coach, used)
      const unused = await add(ctx, gone, 'ownExercises', { coachId: coach, ...own })
      await add(ctx, gone, 'ownExercises', { coachId: coach, ...own, endedAt: 1 })
      await add(ctx, gone, 'favorites', { coachId: coach, exerciseId: libraryId })
      await add(ctx, gone, 'favorites', { coachId: coach, exerciseId: used })
      await add(ctx, gone, 'ownTests', { coachId: coach, ...TEST })
      await add(ctx, gone, 'notebookItems', { coachId: coach, text: 'Kupić gumy' })
      await add(ctx, gone, 'notebookItems', { coachId: coach, text: 'Zadzwonić', tickedAt: 5 })
      const programId = await add(ctx, gone, 'programs', { coachId: coach, state: 'template', name: 'Siła', cycle: CYCLE })
      for (const endedAt of [undefined, 1]) {
        const trainingId = await add(ctx, gone, 'trainings', { programId, name: 'A', color: 'a', endedAt })
        await add(ctx, gone, 'exercises', { trainingId, ...EXERCISE })
        await add(ctx, gone, 'exercises', { trainingId, ...PLAN, ownId: unused, endedAt: 1 })
      }
    })
  }

  for (const [{ userId: client }, now] of [[marek, ola], [ewa, jan]] as const) {
    const own = { client }
    await t.run(async (ctx) => {
      await add(ctx, own, 'billingGrants', { userId: client, planId: 'free' })
      // From before there were programs.
      const trainingId = await add(ctx, own, 'trainings', { clientId: client, name: 'Stary', color: 'a' })
      const exerciseId = await add(ctx, own, 'exercises', { trainingId, ...EXERCISE })
      await add(ctx, own, 'results', { clientId: client, exerciseId, date: DAY, sets: [{ amount: 8, kg: 80 }] })
      await add(ctx, own, 'completions', { clientId: client, trainingId, date: DAY })
      await add(ctx, own, 'reports', {
        clientId: client, weekStart: DAY, sentOn: DAY, sentAt: 1, remark: 'Dobrze',
        answers: { wellbeing: 'good', recovery: 'fully', sleepDuration: 8, sleepQuality: 'deep', diet: 'fullDiet', water: 2, digestion: 'fine' },
      })
      await add(ctx, own, 'maxTests', { clientId: client, exercises: [libraryId, usedOwn.get(now.userId)!] })
    })
    for (const { userId: coach } of [ola, jan]) {
      const isNow = coach === now.userId
      const byCoach = { client, coach }
      await t.run(async (ctx) => {
        await add(ctx, { client, coach, left: null }, 'coachings', {
          coachId: coach, clientId: client, name: 'Rano', ...(!isNow && { endedAt: 1 }),
        })
        const states = isNow ? (['active', 'ended', 'next', 'draft'] as const) : (['ended'] as const)
        for (const state of states) {
          const isDraft = state === 'draft'
          const of = isDraft ? { client, coach, left: null } : byCoach
          const isShown = state === 'active' || state === 'ended'
          const programId = await add(ctx, of, 'programs', { clientId: client, coachId: coach, state, name: state, cycle: CYCLE })
          const trainingId = await add(ctx, of, 'trainings', { programId, name: 'A', color: 'b', ...(isShown && { clientId: client }) })
          const exerciseId = await add(ctx, of, 'exercises', { trainingId, ...EXERCISE })
          await add(ctx, of, 'exercises', { trainingId, ...PLAN, ownId: usedOwn.get(coach)!, endedAt: 1 })
          if (!isShown) continue
          await add(ctx, of, 'results', { clientId: client, exerciseId, date: DAY, sets: [{ amount: 8, kg: 80 }] })
          await add(ctx, of, 'enduranceResults', { clientId: client, trainingId, lineId: trainingId, step: '1', date: DAY, isSection: true, planned: [] })
          await add(ctx, of, 'completions', { clientId: client, trainingId, programId, step: '1', date: DAY })
          await add(ctx, of, 'skippedItems', { clientId: client, trainingId, step: '1', items: [exerciseId, 'endurance'] })
          const reviewId = await add(ctx, of, 'reviews', { clientId: client, coachId: coach, text: 'Tak dalej' })
          await add(ctx, of, 'finishedSteps', { clientId: client, programId, step: '1', finishedOn: DAY, completed: 1, skipped: 0, reviewId })
          await add(ctx, of, 'planChanges', { clientId: client, kind: 'added', what: 'exercise', name: 'Wyciskanie', subject: exerciseId, reviewId })
          await add(ctx, of, 'savedPlans', { clientId: client, coachId: coach, changes: [{ kind: 'added', what: 'exercise', name: 'Wyciskanie' }] })
          for (const about of [{ trainingId }, { trainingId, exerciseId }, { clientId: client }]) {
            const comment = await add(ctx, of, 'comments', { ...about, authorId: client, text: 'Boli', newFrom: client })
            await add(ctx, of, 'comments', { ...about, authorId: coach, text: 'Odpocznij', replyTo: comment })
            await add(ctx, of, 'comments', { ...about, authorId: client, text: 'Już nie', settledAt: 5 })
          }
          const storageId = await ctx.storage.store(new Blob(['x'], { type: 'video/mp4' }))
          files.set(client, [...(files.get(client) ?? []), storageId])
          await add(ctx, of, 'recordings', {
            clientId: client, exerciseId, lineId: exerciseId, storageId, question: 'Prosto?', answer: { text: 'Tak', authorId: coach, at: 1 },
          })
        }
        await add(ctx, byCoach, 'goals', { clientId: client, text: 'Podciągnięcie', addedOn: DAY })
        await add(ctx, byCoach, 'goals', { clientId: client, text: 'Dipy', addedOn: DAY, reachedOn: DAY, reachedAt: 5 })
        const visit = { clientId: client, coachId: coach, date: DAY, kind: 'massage' as const, done: 'Plecy' }
        await add(ctx, byCoach, 'visits', { ...visit, isPublic: true })
        await add(ctx, { ...byCoach, left: { ...visit, isPublic: true } }, 'visits', { ...visit, isPublic: true, next: 'Nogi' })
        await add(ctx, { ...byCoach, left: null }, 'visits', { ...visit, isPublic: false, next: 'Barki' })
        const testId = await add(ctx, byCoach, 'clientTests', { clientId: client, ...TEST, authorId: coach })
        await add(ctx, byCoach, 'clientTests', { clientId: client, ...TEST, authorId: coach, takenOffAt: 5 })
        for (const authorId of [client, coach]) {
          await add(ctx, byCoach, 'bodyPoints', { clientId: client, place: { side: 'front', x: 10, y: 10 }, note: 'Kolano', authorId })
          await add(ctx, byCoach, 'bodyPoints', { clientId: client, place: { side: 'back', x: 10, y: 10 }, note: 'Bark', authorId, closedAt: 5 })
          await add(ctx, byCoach, 'weights', { clientId: client, date: DAY, tenths: 824, authorId })
          await add(ctx, byCoach, 'sizes', { clientId: client, date: DAY, tenths: { waist: 800 }, authorId })
          await add(ctx, byCoach, 'testResults', { clientId: client, test: testId, date: DAY, numbers: { reps: 8 }, authorId })
          await add(ctx, byCoach, 'testResults', { clientId: client, test: 'mas', date: DAY, numbers: { distance: 1400 }, authorId })
          await add(ctx, byCoach, 'maxResults', { clientId: client, date: DAY, maxes: [{ exercise: usedOwn.get(coach)!, kg: 80 }], authorId })
        }
      })
    }
  }
  return { t, ola, jan, marek, ewa, owners, files, usedOwn }
}

it('every table has a decision for what happens to its rows', () => {
  expect(Object.keys(DECISIONS).sort()).toEqual([...tables].sort())
})

describe('in a database with something in every table', () => {
  it('all of a client’s rows go, whoever wrote them, and nobody else’s', async () => {
    const { t, marek, owners, files } = await world()
    const before = await rowsOf(t)
    expect(tables.filter((table) => !Object.values(before).some((each) => each.table === table))).toEqual(['recordingsSize', 'deletions', 'endedSessions'])
    const allFiles = await filesOf(t)

    await marek.as.mutation(api.accounts.remove, {})
    await finish(t)

    const isTheirs = (id: string) => owners.get(id)!.client === marek.userId
    for (const [id, { table }] of Object.entries(before)) if (isTheirs(id)) expect(DECISIONS[table].client).toBe('deleted')
    for (const table of tables) {
      const hasTheirs = Object.entries(before).some(([id, each]) => each.table === table && isTheirs(id))
      expect([table, hasTheirs]).toEqual([table, DECISIONS[table].client === 'deleted'])
    }
    const after = await rowsOf(t)
    const [id, counted] = Object.entries(after).find(([, { table }]) => table === 'recordingsSize')!
    // One byte each.
    expect(counted.row).toMatchObject({ bytes: Object.values(after).filter(({ table }) => table === 'recordings').length })
    delete after[id]
    expect(after).toEqual(Object.fromEntries(Object.entries(before).filter(([id]) => !isTheirs(id))))
    // Nothing that is left mentions them in any way.
    expect(JSON.stringify(after)).not.toContain(marek.userId)
    expect(files.get(marek.userId)).toHaveLength(3)
    expect(await filesOf(t)).toEqual(allFiles.filter((id) => !files.get(marek.userId)!.includes(id)))
  })

  it('a coach’s own rows go, and their clients’ stay as they were', async () => {
    const { t, ola, owners } = await world()
    const before = await rowsOf(t)
    const allFiles = await filesOf(t)

    await ola.as.mutation(api.accounts.remove, {})
    await finish(t)

    const after = await rowsOf(t)
    const fates = new Map<TableNames, Set<Fate>>()
    const isTheirs = (id: string) => owners.get(id)!.coach === ola.userId
    for (const [id, { table, row }] of Object.entries(before)) {
      const { left } = owners.get(id)!
      if (!isTheirs(id) || left === undefined) expect(after[id]).toEqual({ table, row })
      else if (left === null) expect([table, after[id]]).toEqual([table, undefined])
      else expect(after[id]!.row).toMatchObject(left)
      if (!isTheirs(id)) continue
      const fate = left === undefined ? 'kept' : left === null ? 'deleted' : 'partly'
      fates.set(table, (fates.get(table) ?? new Set()).add(fate))
    }
    expect(Object.keys(after).filter((id) => !before[id])).toEqual([])
    for (const [table, { coach }] of Object.entries(DECISIONS) as [TableNames, { coach: Fate }][]) {
      const seen = [...(fates.get(table) ?? [])]
      if (coach === 'partly') expect([table, seen.length === 1 ? seen[0] : 'partly']).toEqual([table, 'partly'])
      else expect([table, seen]).toEqual([table, coach === 'nobody’s' || table === 'maxTests' || table === 'reports' ? [] : [coach]])
    }
    expect(await filesOf(t)).toEqual(allFiles)

    // What the coach wrote for themselves is nowhere, also in the rows that stay for others.
    const kept = Object.entries(after).filter(([id]) => isTheirs(id))
    const left = JSON.stringify(kept)
    // But the client's history says what was changed in their plan, by the name it had then.
    expect([...new Set(kept.filter(([, { row }]) => JSON.stringify(row).includes('Wyciskanie')).map(([, { table }]) => table))]).toEqual(['savedPlans', 'planChanges'])
    for (const text of ['Pchaj', 'example.com', 'Nogi', 'Barki', 'Rano']) expect(left).not.toContain(text)
    // Only as whoever wrote what the clients keep.
    const mentions = Object.values(after).filter(({ row }) => JSON.stringify(row).includes(ola.userId))
    expect([...new Set(mentions.map(({ table }) => table))].sort()).toEqual([
      'bodyPoints', 'clientTests', 'comments', 'maxResults', 'programs', 'recordings', 'reviews', 'savedPlans', 'sizes', 'testResults', 'visits', 'weights',
    ])
  })

  it('nothing is left once everybody has gone, in any order', async () => {
    const { t, ola, jan, marek, ewa } = await world()
    for (const { as } of [ola, marek, ewa, jan]) {
      await as.mutation(api.accounts.remove, {})
      await finish(t)
    }
    const left = Object.values(await rowsOf(t))
    expect(left.map(({ table }) => table)).toEqual(['library', 'recordingsSize'])
    expect(left[1]!.row).toMatchObject({ bytes: 0 })
    expect(await filesOf(t)).toEqual([])
  })
})

describe('at once, before anything is cleaned up', () => {
  it('the person is signed out everywhere, and only they', async () => {
    const { t, marek, ewa } = await world()
    await t.run((ctx) =>
      ctx.runMutation(components.auth.public._internal_dangerous_signIn, {
        claims: { method: 'google', profile: {} }, componentPath: 'authGoogle', userId: marek.userId,
        accessTokenTtlSeconds: 60, refreshInactivityTimeoutSeconds: 3600, sessionMaxLifetimeSeconds: 3600,
      }),
    )
    expect(await sessionsOf(t, marek.userId)).toHaveLength(2)
    await marek.as.mutation(api.accounts.remove, {})
    expect(await sessionsOf(t, marek.userId)).toEqual([])
    expect(await linkedTo(t, `google-${marek.userId}`)).toBeNull()
    expect(await marek.as.query(api.users.me, {})).toBeNull()
    expect(await marek.as.query(api.auth.isAuthenticated, {})).toBe(false)
    await expect(marek.as.mutation(api.accounts.remove, {})).rejects.toThrow('NOT_SIGNED_IN')
    expect(await sessionsOf(t, ewa.userId)).toHaveLength(1)
    expect(await ewa.as.query(api.users.me, {})).toMatchObject({ name: 'Ewa' })
    expect(await linkedTo(t, `google-${ewa.userId}`)).toBe(ewa.userId)
  })

  it('each of their devices, and nobody else’s, is told that the account is deleted', async () => {
    const { t, ola, marek, ewa } = await world()
    const told = (who: Pick<typeof marek, 'as'>) => who.as.query(api.accounts.deletedHere, {})
    // Signed out in the usual way on one device: that isn't the end of the account.
    const out = await signInAs(t, { name: 'Ida', role: 'client' })
    await t.run(async (ctx) => {
      const sessions = await ctx.runQuery(components.auth.public.listSessions, { userId: out.userId })
      await ctx.runMutation(components.auth.public.revokeSessions, { sessionIds: sessions.map(({ sessionId }) => sessionId) })
    })
    expect(await told(marek)).toBeNull()
    const start = Date.now()
    await marek.as.mutation(api.accounts.remove, {})
    const look = async () => {
      expect(await told(marek)).toBe(marek.userId)
      for (const who of [ola, ewa, out]) expect(await told(who)).toBeNull()
      expect(await t.query(api.accounts.deletedHere, {})).toBeNull()
    }
    await look()
    // Also once all the data is gone, for as long as a device can still say who it was.
    for (let step = 0; step < 5; step++) await t.mutation(internal.accounts.deleteData, { userId: marek.userId })
    expect(await t.run((ctx) => ctx.db.query('deletions').collect())).toEqual([])
    await look()
    await runSteps(t)
    // The hourly job leaves them until no token can be valid any more.
    vi.setSystemTime(start + SESSIONS_KEPT_MS - 1000)
    await t.mutation(internal.accounts.resumeDeletions, {})
    await look()
    vi.setSystemTime(start + SESSIONS_KEPT_MS + 1000)
    await t.mutation(internal.accounts.resumeDeletions, {})
    expect(await told(marek)).toBeNull()
    expect(await t.run((ctx) => ctx.db.query('endedSessions').collect())).toEqual([])
  })

  it('a client is gone from the coach’s app', async () => {
    const { t, ola, marek } = await world()
    const clientId = marek.userId
    const exerciseId = await t.run(async (ctx) => (await ctx.db.query('recordings').collect()).find((each) => each.clientId === clientId)!.exerciseId)
    const draft = await t.run(async (ctx) => (await ctx.db.query('programs').collect()).find((each) => each.clientId === clientId && each.state === 'draft')!._id)
    const page = { numItems: 10, cursor: null }
    const { as } = ola
    expect(await as.query(api.programs.prepared, { id: draft })).not.toBeNull()
    expect(await as.query(api.recordings.ofExercise, { exerciseId })).not.toBeNull()

    await marek.as.mutation(api.accounts.remove, {})
    const look = async () => {
      expect(await as.query(api.coachings.clients, {})).toEqual([])
      expect(await as.query(api.coachings.board, { weekStart: DAY })).toEqual([])
      expect(await as.query(api.reviews.queue, {})).toEqual([])
      expect(await as.query(api.trainings.ofClient, { clientId, weekStart: DAY })).toBeNull()
      expect(await as.query(api.reviews.pending, { clientId })).toBeNull()
      expect(await as.query(api.reviews.progress, { clientId, from: '' })).toBeNull()
      expect(await as.query(api.visits.about, { clientId })).toBeNull()
      expect(await as.query(api.weights.about, { clientId })).toBeNull()
      expect(await as.query(api.tests.latest, { clientId })).toEqual([])
      expect(await as.query(api.comments.remarksOf, { clientId })).toBeNull()
      expect((await as.query(api.comments.current, { clientId, paginationOpts: page })).page).toEqual([])
      expect((await as.query(api.visits.ofClient, { clientId, paginationOpts: page })).page).toEqual([])
      expect(await as.query(api.programs.prepared, { id: draft })).toBeNull()
      expect(await as.query(api.programs.earlier, { clientId })).toEqual([])
      expect(await as.query(api.recordings.ofExercise, { exerciseId })).toBeNull()
      await expect(as.mutation(api.weights.save, { clientId, date: DAY, kg: 80, seen: null })).rejects.toThrow('NOT_YOUR_CLIENT')
    }
    await look()
    await finish(t)
    await look()
  })

  it('a coach’s invitation stops working, and their client has no coach', async () => {
    const { t, ola, marek } = await world()
    const code = `code-${ola.userId}`
    const stranger = await signInAs(t, { name: 'Ida', role: 'client' })
    expect(await stranger.as.query(api.invitations.open, { code })).toMatchObject({ coachName: 'Ola' })
    await ola.as.mutation(api.accounts.remove, {})
    expect(await stranger.as.query(api.invitations.open, { code })).toBeNull()
    await expect(stranger.as.mutation(api.invitations.accept, { code })).rejects.toThrow('INVITATION_NOT_FOUND')
    expect(await marek.as.query(api.coachings.coach, {})).toBeNull()
    expect(await marek.as.query(api.users.me, {})).toMatchObject({ name: 'Marek', effortScale: 'rir' })
  })
})

describe('a client whose coach is gone', () => {
  it('has everything, with nobody’s name on it, and can join another coach', async () => {
    const { t, ola, jan, marek } = await world()
    const clientId = marek.userId
    const { as } = marek
    const page = { numItems: 50, cursor: null }
    const see = async (who = as) => ({
      plan: (await who.query(api.trainings.ofClient, { clientId, weekStart: DAY }))!,
      remarks: (await who.query(api.comments.current, { clientId, paginationOpts: page })).page,
      weights: (await who.query(api.weights.entries, { clientId, paginationOpts: page })).page,
      points: await who.query(api.bodyPoints.ofClient, { clientId }),
    })
    const before = await see()
    const { exerciseId } = await t.run(async (ctx) => (await ctx.db.query('recordings').collect()).find((each) => each.clientId === clientId)!)
    await ola.as.mutation(api.accounts.remove, {})

    const look = async (who = as) => {
      const now = await see(who)
      expect(now.plan.trainings.map(({ name }) => name)).toEqual(before.plan.trainings.map(({ name }) => name))
      expect(now.remarks).toHaveLength(before.remarks.length)
      const replies = now.remarks.flatMap((remark) => remark.replies)
      expect(replies.filter(({ isAuthorGone }) => isAuthorGone)).not.toHaveLength(0)
      for (const { authorName, isAuthorGone } of replies) expect([authorName, isAuthorGone]).toEqual(isAuthorGone ? [null, true] : ['Jan', undefined])
      expect(now.remarks.every(({ isAuthorGone }) => !isAuthorGone)).toBe(true)
      const added = now.weights.map(({ addedBy }) => addedBy).filter((each) => each !== null)
      expect(added.map(({ name, isAuthorGone }) => name ?? isAuthorGone).sort()).toEqual(['Jan', true])
      expect(JSON.stringify(now.points)).toContain('"isAuthorGone":true')
      expect((await who.query(api.recordings.ofExercise, { exerciseId }))!.recordings[0]!.answer).toMatchObject({ authorName: null, isAuthorGone: true })
      expect(JSON.stringify(now)).not.toContain('Ola')
    }
    await look()
    const reviews = await as.query(api.reviews.mine, {})
    expect(reviews.filter(({ isAuthorGone }) => isAuthorGone)).toHaveLength(2)
    expect(reviews.filter(({ coachName }) => coachName === 'Jan')).toHaveLength(1)
    await finish(t)
    await look()

    await as.mutation(api.invitations.accept, { code: `code-${jan.userId}` })
    await look(jan.as)
    expect(await jan.as.query(api.programs.earlier, { clientId })).toHaveLength(2)
  })

  it('sees an exercise of the coach as a deleted one, and its sets still count', async () => {
    const { t, ola, marek, usedOwn } = await world()
    const clientId = marek.userId
    const { as } = marek
    const ownId = usedOwn.get(ola.userId)!
    await t.run(async (ctx) => {
      const inPlan = (await ctx.db.query('exercises').collect()).filter((each) => 'ownId' in each && each.ownId === ownId)
      const results = await ctx.db.query('results').collect()
      for (const { _id, trainingId } of inPlan) {
        const training = (await ctx.db.get('trainings', trainingId))!
        if (training.clientId !== clientId) continue
        await ctx.db.patch('exercises', _id, { endedAt: undefined })
        await ctx.db.insert('results', { clientId, exerciseId: _id, date: DAY, sets: results[0]!.sets })
      }
    })
    const page = async () => (await as.query(api.trainings.ofClient, { clientId, weekStart: DAY }))!
    const { week } = await page()
    expect(week.bodyParts.find(({ part }) => part === 'chest')!.sets).toBe(2)
    await ola.as.mutation(api.accounts.remove, {})
    await finish(t)
    const now = await page()
    expect(now.week).toEqual(week)
    expect(now.trainings[0]!.exercises.map(({ name, missing }) => missing ?? name)).toEqual(['RDL', 'deleted'])
    expect(await as.query(api.ownExercises.get, { id: ownId })).toBeNull()
    expect(await as.query(api.maxes.about, { clientId })).not.toBeNull()
  })
})

describe('signing in again', () => {
  it('with the same Google account makes a new, empty one, also while the old data is being deleted', async () => {
    const { t, marek } = await world()
    const googleId = `google-${marek.userId}`
    await marek.as.mutation(api.accounts.remove, {})
    // What Convex Auth does for an account it has no link for.
    expect(await linkedTo(t, googleId)).toBeNull()
    const again = await signInAs(t, { name: 'Marek' })
    await link(t, googleId, again.userId)
    const look = async () => {
      expect(await linkedTo(t, googleId)).toBe(again.userId)
      expect(await again.as.query(api.users.me, {})).toMatchObject({ id: again.userId, role: 'client' })
      expect(await again.as.query(api.coachings.coach, {})).toBeNull()
      expect(await again.as.query(api.reviews.mine, {})).toEqual([])
      expect(await again.as.query(api.trainings.ofClient, { clientId: again.userId, weekStart: DAY })).toMatchObject({ trainings: [] })
      expect(await again.as.query(api.trainings.ofClient, { clientId: marek.userId, weekStart: DAY })).toBeNull()
    }
    await again.as.mutation(api.users.chooseRole, { role: 'client' })
    await again.as.mutation(api.weights.save, { clientId: again.userId, date: DAY, kg: 80, seen: null })
    await look()
    await finish(t)
    await look()
    expect(await again.as.query(api.weights.last, { clientId: again.userId })).not.toBeNull()
  })
})

it('an admin who was both a coach and a client loses both sides, whichever they are now', async () => {
  const t = setupTest()
  const { userId, as } = savingAtOnce(t, await signInAs(t, { name: 'Ada', role: 'coach', isAdmin: true }))
  await as.mutation(api.programs.createTemplate, { name: 'X' })
  await as.mutation(api.invitations.create, {})
  // Their own client.
  await as.mutation(api.invitations.accept, { code: (await as.query(api.invitations.mine, {}))! })
  await as.mutation(api.weights.save, { clientId: userId, date: DAY, kg: 80, seen: null })
  await as.mutation(api.accounts.remove, {})
  await finish(t)
  expect(await rowsOf(t)).toEqual({})
})

it('a client’s comment goes also when what it was about is gone already', async () => {
  const t = setupTest()
  const { userId, as } = await signInAs(t, { name: 'Marek', role: 'client' })
  await t.run(async (ctx) => {
    const trainingId = await ctx.db.insert('trainings', { name: 'A', color: 'a' })
    await ctx.db.insert('comments', { trainingId, authorId: userId, text: 'Boli' })
    await ctx.db.delete('trainings', trainingId)
  })
  await as.mutation(api.accounts.remove, {})
  await finish(t)
  expect(await rowsOf(t)).toEqual({})
})

it('someone who hasn’t chosen a role can go too', async () => {
  const t = setupTest()
  const { as } = await signInAs(t, { name: 'Ada' })
  await as.mutation(api.accounts.remove, {})
  await finish(t)
  expect(await rowsOf(t)).toEqual({})
})

describe('a large account', () => {
  /** Rows for a few steps, with more exercises in a training than one step deletes. */
  async function large() {
    // Convex's own limits.
    const t = setupTest(true)
    const ola = savingAtOnce(t, await signInAs(t, { name: 'Ola', role: 'coach' }))
    const marek = await signInAs(t, { name: 'Marek', role: 'client' })
    const clientId = marek.userId
    await t.run((ctx) => ctx.db.insert('coachings', { coachId: ola.userId, clientId }))
    for (let plan = 0; plan < 3; plan++) {
      await t.run(async (ctx) => {
        const programId = await ctx.db.insert('programs', { clientId, coachId: ola.userId, state: 'ended', cycle: CYCLE })
        for (let count = 0; count < 5; count++) {
          const trainingId = await ctx.db.insert('trainings', { clientId, programId, name: 'A', color: 'a' })
          for (let each = 0; each < ROWS_AT_ONCE / 2 + 7; each++) {
            const exerciseId = await ctx.db.insert('exercises', { trainingId, ...EXERCISE })
            await ctx.db.insert('results', { clientId, exerciseId, date: DAY, sets: [{ amount: 8, kg: 80 }] })
          }
        }
      })
    }
    const count = async () => Object.keys(await rowsOf(t)).length
    return { t, ola, marek, count }
  }

  it('is deleted in steps', async () => {
    const { t, marek, count } = await large()
    await marek.as.mutation(api.accounts.remove, {})
    let steps = 0
    let last = await count()
    // The coach, and the note for the client's devices.
    while (last > 2) {
      await t.mutation(internal.accounts.deleteData, { userId: marek.userId })
      steps += 1
      const next = await count()
      // Each one gets further, and none does too much.
      expect(next).toBeLessThan(last)
      expect(last - next).toBeLessThanOrEqual(ROWS_AT_ONCE + 1)
      last = next
    }
    expect(steps).toBeGreaterThan(5)
    // Only the coach is left. The steps that were scheduled find nothing to do.
    await finish(t)
    expect(Object.values(await rowsOf(t)).map(({ table }) => table)).toEqual(['users'])
  })

  it('goes on where it stopped when a step fails', async () => {
    const { t, marek, count } = await large()
    await marek.as.mutation(api.accounts.remove, {})
    await t.mutation(internal.accounts.deleteData, { userId: marek.userId })
    // What was scheduled never comes.
    await t.run(async (ctx) => {
      for (const { _id } of await ctx.db.system.query('_scheduled_functions').collect()) await ctx.scheduler.cancel(_id)
    })
    const left = await count()
    expect(left).toBeGreaterThan(ROWS_AT_ONCE)

    // It may only be slow.
    await t.mutation(internal.accounts.resumeDeletions, {})
    await runSteps(t)
    expect(await count()).toBe(left)

    vi.setSystemTime(Date.now() + STALLED_AFTER_MS + 1000)
    await t.mutation(internal.accounts.resumeDeletions, {})
    await runSteps(t)
    // The coach, and the note for the client's devices, which is not old enough yet.
    expect(await count()).toBe(2)
  })

  it('is reported when it isn’t done after a day', async () => {
    const { t, marek } = await large()
    const report = vi.spyOn(console, 'error').mockImplementation(() => {})
    await marek.as.mutation(api.accounts.remove, {})
    const DAY_MS = 24 * 60 * 60 * 1000
    const start = Date.now()
    vi.setSystemTime(start + DAY_MS - 1000)
    await t.mutation(internal.accounts.resumeDeletions, {})
    expect(report).not.toHaveBeenCalled()
    vi.setSystemTime(start + DAY_MS + STALLED_AFTER_MS)
    await t.mutation(internal.accounts.resumeDeletions, {})
    expect(report).toHaveBeenCalledOnce()
    // By the id alone.
    expect(report.mock.calls[0]!.join(' ')).toContain(marek.userId)
    expect(report.mock.calls[0]!.join(' ')).not.toContain('Marek')
    report.mockRestore()
    // And it still goes on.
    await finish(t)
    expect(await t.run((ctx) => ctx.db.query('deletions').collect())).toEqual([])
  })

  it('is never someone’s who hasn’t deleted it', async () => {
    const { t, ola, marek } = await large()
    const before = await rowsOf(t)
    await t.mutation(internal.accounts.deleteData, { userId: marek.userId })
    // Not even with a mistake in the table that says whose data to delete.
    const id = await t.run((ctx) => ctx.db.insert('deletions', { userId: ola.userId, steppedAt: 1 }))
    await t.mutation(internal.accounts.deleteData, { userId: ola.userId })
    await finish(t)
    await t.run((ctx) => ctx.db.delete('deletions', id))
    expect(await rowsOf(t)).toEqual(before)
  })
})

it('a coach with a lot of clients and drafts leaves at once', async () => {
  const t = setupTest(true)
  const ola = savingAtOnce(t, await signInAs(t, { name: 'Ola', role: 'coach' }))
  const clients: Id<'users'>[] = []
  for (let part = 0; part < 3; part++) {
    await t.run(async (ctx) => {
      for (let count = 0; count < 100; count++) {
        const clientId = await ctx.db.insert('users', { name: 'K', role: 'client' })
        clients.push(clientId)
        await ctx.db.insert('coachings', { coachId: ola.userId, clientId })
        const programId = await ctx.db.insert('programs', { coachId: ola.userId, clientId, state: 'draft', cycle: CYCLE })
        await ctx.db.insert('trainings', { programId, name: 'A', color: 'a' })
      }
    })
  }
  await ola.as.mutation(api.accounts.remove, {})
  expect(await t.run((ctx) => ctx.db.query('coachings').collect())).toEqual([])
  await finish(t)
  expect(Object.keys(await rowsOf(t)).sort()).toEqual([...clients].sort())
})
