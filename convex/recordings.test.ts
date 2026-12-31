import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, internal } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { BILLING_PLANS } from './model/billingPlans'
import { MAX_CLIENTS_SHOWN } from './model/coachings'
import { MAX_ALL_RECORDINGS_SIZE, MAX_CARD_RECORDINGS, MAX_RECORDING_SIZE } from './model/recordings'
import schema from './schema'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

const DAY = 24 * 60 * 60 * 1000
const START = Date.parse('2026-12-01T10:00:00Z')
const FREE = BILLING_PLANS.free.limits.recordingsPerClient!
const FIELDS = { name: 'RDL', sets: 3, measure: 'reps' as const, target: '', note: '', bodyParts: [] }
const video = (size = 10, type = 'video/mp4') => new Blob([new Uint8Array(size)], { type })

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(START)
})
afterEach(() => vi.useRealTimers())

async function setup() {
  const t = setupTest()
  const coach = savingAtOnce(t, await signInAs(t, { name: 'Ola', role: 'coach' }))
  const client = await signInAs(t, { name: 'Marek Lis', role: 'client' })
  const stranger = await signInAs(t, { name: 'Ida', role: 'client' })
  const otherCoach = savingAtOnce(t, await signInAs(t, { name: 'Jan', role: 'coach' }))
  const clientId = client.userId
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const trainingId = await coach.as.mutation(api.trainings.create, { plan: { clientId }, name: 'A' })
  const add = (name: string) => coach.as.mutation(api.exercises.create, { trainingId, fields: { ...FIELDS, name } })
  const exerciseId = await add('RDL')
  const store = (blob = video()) => t.run((ctx) => ctx.storage.store(blob))
  const attach = (storageId: Id<'_storage'>, fields: { exerciseId?: Id<'exercises'>; question?: string; seconds?: number } = {}) =>
    client.as.mutation(api.recordings.attach, { exerciseId, storageId, question: '', ...fields })
  const send = async (fields: Parameters<typeof attach>[1] = {}) => {
    const answer = await attach(await store(), fields)
    if (answer.id === undefined) throw new Error(answer.problem)
    return answer.id
  }
  const read = (who: Pick<typeof t, 'query'> = client.as, id = exerciseId) => who.query(api.recordings.ofExercise, { exerciseId: id })
  const ids = async (who?: Pick<typeof t, 'query'>, id?: Id<'exercises'>) => (await read(who, id))?.recordings.map((each) => each.id)
  const files = () => t.run(async (ctx) => (await ctx.db.system.query('_storage').collect()).map(({ _id }) => _id))
  const rows = () => t.run((ctx) => ctx.db.query('recordings').collect())
  const card = async () => (await coach.as.query(api.coachings.board, { weekStart: '2026-11-30' }))[0]!.recordings
  const changeCoach = (coachId?: Id<'users'>) =>
    t.run(async (ctx) => {
      for (const { _id, endedAt } of await ctx.db.query('coachings').collect()) {
        if (endedAt === undefined) await ctx.db.patch('coachings', _id, { endedAt: Date.now() })
      }
      if (coachId) await ctx.db.insert('coachings', { coachId, clientId })
    })
  const runJobs = async () => {
    await t.mutation(internal.recordings.deleteExpired, {})
    await t.mutation(internal.recordings.deleteUnusedFiles, { cursor: null })
    await t.finishAllScheduledFunctions(vi.runAllTimers)
  }
  return {
    t, coach, client, clientId, stranger, otherCoach, trainingId, exerciseId,
    add, store, attach, send, read, ids, files, rows, card, changeCoach, runJobs,
  }
}

describe('who gets a recording', () => {
  it('the client and their current coach, and nobody else', async () => {
    const { t, coach, stranger, otherCoach, send, read, ids, changeCoach } = await setup()
    const id = await send({ question: ' Prosto? ', seconds: 24.4 })
    expect(await read()).toEqual({
      clientName: 'Marek Lis',
      recordings: [{
        id, at: expect.any(Number), until: expect.any(Number), seconds: 24.4, url: expect.stringContaining('/api/storage/'),
        isNew: false, question: 'Prosto?', answer: null,
      }],
      places: { used: 1, limit: FREE, isFull: false, canUpgrade: false, isStorageFull: false },
      elsewhere: [],
      isGone: false,
      isInPlan: true,
    })
    const [mine] = (await read())!.recordings
    expect(mine!.until - mine!.at).toBe(30 * DAY)
    expect(await read(coach.as)).toMatchObject({ recordings: [{ id, isNew: true, url: expect.any(String) }], places: { canUpgrade: true } })
    for (const who of [stranger.as, otherCoach.as, t]) expect(await read(who)).toBeNull()

    // The new coach sees it at once, the former one no longer.
    await changeCoach(otherCoach.userId)
    expect(await read(coach.as)).toBeNull()
    expect(await ids(otherCoach.as)).toEqual([id])
  })

  it('never says where a file is stored', async () => {
    const { coach, read, attach, store } = await setup()
    const storageId = await store()
    await attach(storageId)
    expect(JSON.stringify([await read(), await read(coach.as)])).not.toContain(storageId)
  })

  it('lets only the client delete it, with its file, and answers the same for one that isn’t theirs', async () => {
    const { t, coach, client, stranger, send, files, rows } = await setup()
    const id = await send()
    for (const who of [coach.as, stranger.as]) expect(await who.mutation(api.recordings.remove, { id })).toBeNull()
    await expect(t.mutation(api.recordings.remove, { id })).rejects.toThrow('NOT_SIGNED_IN')
    expect(await rows()).toHaveLength(1)
    expect(await files()).toHaveLength(1)
    await client.as.mutation(api.recordings.remove, { id })
    expect(await rows()).toEqual([])
    expect(await files()).toEqual([])
    expect(await client.as.mutation(api.recordings.remove, { id })).toBeNull()
  })

  it('leaves a client without a coach their own, to watch and delete but not to add to', async () => {
    const { client, exerciseId, send, read, store, attach, files, changeCoach } = await setup()
    const id = await send()
    await changeCoach()
    expect(await read()).toMatchObject({ recordings: [{ id }], places: null })
    await expect(client.as.mutation(api.recordings.start, { exerciseId })).rejects.toThrow('NO_COACH')
    expect(await attach(await store())).toEqual({ problem: 'NO_COACH' })
    await client.as.mutation(api.recordings.remove, { id })
    expect(await files()).toEqual([])
  })
})

describe('a client’s other recordings', () => {
  it('are with an exercise when their own has left the plan, for the client only', async () => {
    const { coach, client, exerciseId, add, send, read, files } = await setup()
    const gone = await add('Dipy')
    await send()
    const id = await send({ exerciseId: gone })
    const elsewhere = async (who = client.as, exercise = exerciseId) =>
      (await read(who, exercise))!.elsewhere.map((each) => [each.id, each.exercise.name])
    expect(await elsewhere()).toEqual([])
    await coach.as.mutation(api.exercises.remove, { id: gone })
    expect((await read())!.places).toMatchObject({ isFull: false })
    expect(await elsewhere()).toEqual([[id, 'Dipy']])
    expect(await elsewhere(coach.as)).toEqual([])
    // Opened from an upload that was refused, the one that is gone says so.
    expect(await read(client.as, gone)).toMatchObject({ isGone: false, recordings: [{ id }], elsewhere: [] })
    vi.setSystemTime(START + DAY + 1)
    expect(await read(client.as, gone)).toMatchObject({ isGone: true, recordings: [{ id }], elsewhere: [] })
    await client.as.mutation(api.recordings.remove, { id })
    expect(await elsewhere()).toEqual([])
    expect(await files()).toHaveLength(1)
  })

  it('aren’t there while a copy of their exercise is in the plan', async () => {
    const { t, coach, clientId, exerciseId, add, send, read, client } = await setup()
    const other = await add('Dipy')
    await send()
    const draft = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'client', clientId } })
    await coach.as.mutation(api.programs.confirm, { id: draft, start: 'now', today: '2026-12-01' })
    const copyOf = async (id: Id<'exercises'>) =>
      (await t.run((ctx) => ctx.db.query('exercises').collect())).find(({ lineId }) => lineId === id)!._id
    const copy = await copyOf(other)
    expect(await read(client.as, copy)).toMatchObject({ isGone: false, elsewhere: [] })
    await coach.as.mutation(api.exercises.remove, { id: await copyOf(exerciseId) })
    expect(await read(client.as, copy)).toMatchObject({ elsewhere: [{ exercise: { name: 'RDL' } }] })
  })

  it('are all there without a coach', async () => {
    const { add, send, read, changeCoach } = await setup()
    const id = await send({ exerciseId: await add('Dipy') })
    await changeCoach()
    expect(await read()).toMatchObject({ places: null, recordings: [], elsewhere: [{ id, exercise: { name: 'Dipy' } }] })
  })
})

describe('sending a recording', () => {
  it('gives the address only to the client of the exercise', async () => {
    const { t, coach, client, stranger, exerciseId } = await setup()
    expect(await client.as.mutation(api.recordings.start, { exerciseId })).toContain('http')
    await expect(coach.as.mutation(api.recordings.start, { exerciseId })).rejects.toThrow('NOT_ALLOWED')
    await expect(stranger.as.mutation(api.recordings.start, { exerciseId })).rejects.toThrow('EXERCISE_NOT_FOUND')
    await expect(t.mutation(api.recordings.start, { exerciseId })).rejects.toThrow('NOT_SIGNED_IN')
  })

  it('refuses anyone else’s attempt to attach, without touching the file', async () => {
    const { t, coach, stranger, exerciseId, store, files } = await setup()
    const storageId = await store()
    const args = { exerciseId, storageId, question: '' }
    await expect(coach.as.mutation(api.recordings.attach, args)).rejects.toThrow('NOT_ALLOWED')
    await expect(stranger.as.mutation(api.recordings.attach, args)).rejects.toThrow('EXERCISE_NOT_FOUND')
    await expect(t.mutation(api.recordings.attach, args)).rejects.toThrow('NOT_SIGNED_IN')
    expect(await files()).toEqual([storageId])

    // One that isn't there at all is answered the same.
    const gone = await t.run(async (ctx) => {
      const { _id, _creationTime, ...fields } = (await ctx.db.get('exercises', exerciseId))!
      const id = await ctx.db.insert('exercises', fields)
      await ctx.db.delete('exercises', id)
      return id
    })
    await expect(stranger.as.mutation(api.recordings.start, { exerciseId: gone })).rejects.toThrow('EXERCISE_NOT_FOUND')
    await expect(stranger.as.mutation(api.recordings.attach, { ...args, exerciseId: gone })).rejects.toThrow('EXERCISE_NOT_FOUND')
    expect(await files()).toEqual([storageId])
  })

  it('goes by the stored size and type, and deletes a file it refuses', async () => {
    const { store, attach, files, rows } = await setup()
    expect(await attach(await store(video(MAX_RECORDING_SIZE + 1)))).toEqual({ problem: 'TOO_LARGE' })
    expect(await attach(await store(video(10, 'text/html')))).toEqual({ problem: 'NOT_A_VIDEO' })
    expect(await attach(await store(video(10, '')))).toEqual({ problem: 'NOT_A_VIDEO' })
    expect(await files()).toEqual([])
    expect(await rows()).toEqual([])
    expect(await attach(await store(video(MAX_RECORDING_SIZE)))).toHaveProperty('id')
  })

  it('takes a video of any length, or of none that can be told', async () => {
    const { send, read } = await setup()
    for (const seconds of [3600, undefined, NaN, Infinity, -1]) await send({ seconds })
    const lengths = (await read())!.recordings.map(({ seconds }) => seconds)
    expect(lengths).toEqual([null, null, null, null, 3600])
  })

  it('attaches a file once, and never takes or deletes one that is in use', async () => {
    const { t, stranger, otherCoach, store, attach, add, files, rows } = await setup()
    const storageId = await store()
    const first = await attach(storageId)
    // The same again is the answer that got lost.
    expect(await attach(storageId)).toEqual(first)
    expect(await attach(storageId, { exerciseId: await add('Dipy') })).toEqual({ problem: 'FILE_GONE' })

    await t.run((ctx) => ctx.db.insert('coachings', { coachId: otherCoach.userId, clientId: stranger.userId }))
    const plan = { clientId: stranger.userId }
    const trainingId = await otherCoach.as.mutation(api.trainings.create, { plan, name: 'B' })
    const exerciseId = await otherCoach.as.mutation(api.exercises.create, { trainingId, fields: FIELDS })
    const theft = await stranger.as.mutation(api.recordings.attach, { exerciseId, storageId, question: '' })
    expect(theft).toEqual({ problem: 'FILE_GONE' })
    expect(await rows()).toHaveLength(1)
    expect(await files()).toEqual([storageId])
  })

  it('says when the file is gone, or the exercise left the plan more than a day ago', async () => {
    const { t, coach, client, exerciseId, store, attach, files } = await setup()
    const gone = await store()
    await t.run((ctx) => ctx.storage.delete(gone))
    expect(await attach(gone)).toEqual({ problem: 'FILE_GONE' })
    await coach.as.mutation(api.exercises.remove, { id: exerciseId })
    vi.setSystemTime(START + DAY + 1)
    await expect(client.as.mutation(api.recordings.start, { exerciseId })).rejects.toThrow('EXERCISE_NOT_FOUND')
    expect(await attach(await store())).toEqual({ problem: 'EXERCISE_GONE' })
    expect(await files()).toEqual([])
  })
})

describe('a plan that changes while a recording is on its way', () => {
  /** The client completes the last training, and the plan that waited for it begins. */
  const change = async ({ coach, client, clientId, trainingId }: Awaited<ReturnType<typeof setup>>, isCopied: boolean) => {
    await coach.as.mutation(api.programs.setCycle, { plan: { clientId }, cycle: { kind: 'simple', repeats: 1 } })
    const next = await coach.as.mutation(api.programs.prepare, {
      clientId,
      from: isCopied ? { kind: 'client', clientId } : { kind: 'scratch' },
    })
    if (!isCopied) {
      const id = await coach.as.mutation(api.trainings.create, { plan: { programId: next }, name: 'B' })
      await coach.as.mutation(api.exercises.create, { trainingId: id, fields: { ...FIELDS, name: 'Dipy' } })
    }
    await coach.as.mutation(api.programs.confirm, { id: next, start: 'after', today: '2026-12-01' })
    return () => client.as.mutation(api.trainings.complete, { id: trainingId, step: '1', date: '2026-12-01' })
  }
  const inPlan = ({ t }: Awaited<ReturnType<typeof setup>>) =>
    t.run(async (ctx) => {
      const program = await ctx.db.query('programs').filter((q) => q.eq(q.field('state'), 'active')).unique()
      const training = await ctx.db.query('trainings').filter((q) => q.eq(q.field('programId'), program!._id)).unique()
      return (await ctx.db.query('exercises').filter((q) => q.eq(q.field('trainingId'), training!._id)).first())!._id
    })

  it('puts it at the copy of the exercise in the new plan', async () => {
    const all = await setup()
    const { client, exerciseId, store, attach, rows, read, card } = all
    const complete = await change(all, true)
    await client.as.mutation(api.recordings.start, { exerciseId })
    const storageId = await store()
    await complete()
    const copy = await inPlan(all)
    expect(copy).not.toBe(exerciseId)
    const first = await attach(storageId)
    expect(first).toHaveProperty('id')
    expect(await rows()).toMatchObject([{ exerciseId: copy, lineId: exerciseId }])
    // The answer got lost, and the same is sent again.
    expect(await attach(storageId)).toEqual(first)
    expect(await card()).toEqual({ new: 1, newest: { exerciseId: copy, step: null } })
    // One only chosen by then can be sent for as long as there is a copy.
    vi.setSystemTime(START + 5 * DAY)
    expect(await read(client.as)).toMatchObject({ isGone: false, isInPlan: false })
    expect(await read(client.as, copy)).toMatchObject({ isGone: false, isInPlan: true })
    expect(await client.as.mutation(api.recordings.start, { exerciseId })).toContain('http')
  })

  it('keeps it at the exercise it was filmed for when the new plan has no copy, for a day', async () => {
    const all = await setup()
    const { client, exerciseId, store, attach, rows, read } = all
    const complete = await change(all, false)
    await client.as.mutation(api.recordings.start, { exerciseId })
    const storageId = await store()
    await complete()
    expect(await attach(storageId)).toHaveProperty('id')
    expect(await rows()).toMatchObject([{ exerciseId, lineId: exerciseId }])
    expect(await read(client.as, await inPlan(all))).toMatchObject({ recordings: [], elsewhere: [{ exercise: { name: 'RDL' } }] })
    expect(await read()).toMatchObject({ isGone: false, isInPlan: false })
    expect(await client.as.mutation(api.recordings.start, { exerciseId })).toContain('http')
    vi.setSystemTime(START + DAY + 1)
    expect(await read()).toMatchObject({ isGone: true })
    await expect(client.as.mutation(api.recordings.start, { exerciseId })).rejects.toThrow('EXERCISE_NOT_FOUND')
    expect(await attach(await store())).toEqual({ problem: 'EXERCISE_GONE' })
  })

  it.each(['exercise', 'training'] as const)('takes it for a day after the coach removes the %s', async (what) => {
    const { coach, client, trainingId, exerciseId, store, attach, read } = await setup()
    await client.as.mutation(api.recordings.start, { exerciseId })
    const storageId = await store()
    if (what === 'exercise') await coach.as.mutation(api.exercises.remove, { id: exerciseId })
    else await coach.as.mutation(api.trainings.remove, { id: trainingId })
    expect(await read()).toMatchObject({ isGone: false })
    expect(await attach(storageId)).toHaveProperty('id')
    vi.setSystemTime(START + DAY + 1)
    expect(await read()).toMatchObject({ isGone: true })
  })

  it('counts the day from when the exercise first left, not from the end of its plan', async () => {
    const all = await setup()
    const { coach, client, exerciseId, add } = all
    await add('Dipy')
    const complete = await change(all, false)
    await coach.as.mutation(api.exercises.remove, { id: exerciseId })
    vi.setSystemTime(START + DAY + 1)
    await complete()
    await expect(client.as.mutation(api.recordings.start, { exerciseId })).rejects.toThrow('EXERCISE_NOT_FOUND')
  })
})

describe('the places for recordings', () => {
  it('are the client’s for all exercises together, checked when starting and when attaching', async () => {
    const { t, coach, client, exerciseId, send, store, attach, add, read, files } = await setup()
    const other = await add('Dipy')
    const elsewhere = await send({ exerciseId: other })
    for (let sent = 1; sent < FREE - 1; sent++) await send()
    // Two uploads at once, with one place left.
    const [a, b] = [await store(), await store()]
    await client.as.mutation(api.recordings.start, { exerciseId })
    await client.as.mutation(api.recordings.start, { exerciseId })
    const both = await Promise.all([attach(a), attach(b)])
    expect(both.filter((each) => 'problem' in each)).toEqual([{ problem: 'PLACES_USED' }])
    expect(await files()).toHaveLength(FREE)

    await expect(client.as.mutation(api.recordings.start, { exerciseId })).rejects.toThrow('PLACES_USED')
    expect(await read()).toMatchObject({
      places: { used: FREE, limit: FREE, isFull: true, canUpgrade: false },
      elsewhere: [{ id: elsewhere, exercise: { name: 'Dipy' }, url: expect.any(String) }],
    })
    expect(await read(coach.as)).toMatchObject({ places: { isFull: true, canUpgrade: true }, elsewhere: [] })

    // Deleting one makes room.
    await client.as.mutation(api.recordings.remove, { id: elsewhere })
    expect(await read()).toMatchObject({ places: { used: FREE - 1, isFull: false }, elsewhere: [] })
    await send()
    expect(await t.run((ctx) => ctx.db.query('recordings').collect())).toHaveLength(FREE)
  })

  it('are more on a paid plan, and nothing is lost when it ends', async () => {
    const { t, coach, client, exerciseId, send, store, attach, read, ids, runJobs } = await setup()
    await t.mutation(internal.billing.grant, { userId: coach.userId, planId: 'pro' })
    const sent = []
    for (let count = 0; count < FREE + 2; count++) sent.unshift(await send())
    const limit = BILLING_PLANS.pro.limits.recordingsPerClient
    expect(await read(coach.as)).toMatchObject({ places: { used: FREE + 2, limit, isFull: false, canUpgrade: false } })

    await t.mutation(internal.billing.endGrant, { userId: coach.userId })
    await runJobs()
    expect(await ids()).toEqual(sent)
    expect(await ids(coach.as)).toEqual(sent)
    expect(await read()).toMatchObject({ places: { used: FREE + 2, limit: FREE, isFull: true } })
    await expect(client.as.mutation(api.recordings.start, { exerciseId })).rejects.toThrow('PLACES_USED')
    expect(await attach(await store())).toEqual({ problem: 'PLACES_USED' })
    for (const id of sent.slice(0, 2)) await client.as.mutation(api.recordings.remove, { id })
    await expect(client.as.mutation(api.recordings.start, { exerciseId })).rejects.toThrow('PLACES_USED')
    await client.as.mutation(api.recordings.remove, { id: sent[2]! })
    await send()
  })
})

describe('the room for all recordings together', () => {
  /** Leaves `left` bytes of it, as if other clients had sent the rest. */
  const leave = (t: ReturnType<typeof setupTest>, left: number) =>
    t.run(async (ctx) => {
      const row = await ctx.db.query('recordingsSize').unique()
      if (row) await ctx.db.delete('recordingsSize', row._id)
      await ctx.db.insert('recordingsSize', { bytes: MAX_ALL_RECORDINGS_SIZE - left })
    })
  const used = (t: ReturnType<typeof setupTest>) => t.run(async (ctx) => (await ctx.db.query('recordingsSize').unique())?.bytes ?? null)

  it('has to be enough for the largest file before one can be started, and only the client is told', async () => {
    const { t, coach, client, exerciseId, read } = await setup()
    await leave(t, MAX_RECORDING_SIZE)
    expect(await read()).toMatchObject({ places: { isStorageFull: false } })
    expect(await client.as.mutation(api.recordings.start, { exerciseId })).toContain('http')
    await leave(t, MAX_RECORDING_SIZE - 1)
    expect(await read()).toMatchObject({ places: { isStorageFull: true, isFull: false } })
    expect(await read(coach.as)).toMatchObject({ places: { isStorageFull: false } })
    await expect(client.as.mutation(api.recordings.start, { exerciseId })).rejects.toThrow('STORAGE_FULL')
  })

  it('is checked again with the real size when files arrive, also several at the same time', async () => {
    const { t, coach, stranger, exerciseId, store, attach, files, rows } = await setup()
    await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId: stranger.userId }))
    const trainingId = await coach.as.mutation(api.trainings.create, { plan: { clientId: stranger.userId }, name: 'B' })
    const theirs = await coach.as.mutation(api.exercises.create, { trainingId, fields: FIELDS })
    await leave(t, 25)
    const sent = [await store(), await store(), await store()]
    const answers = await Promise.all([
      attach(sent[0]!),
      stranger.as.mutation(api.recordings.attach, { exerciseId: theirs, storageId: sent[1]!, question: '' }),
      attach(sent[2]!, { exerciseId }),
    ])
    expect(answers.filter((each) => 'problem' in each)).toEqual([{ problem: 'STORAGE_FULL' }])
    expect(await rows()).toHaveLength(2)
    expect(await files()).toHaveLength(2)
    expect(await used(t)).toBe(MAX_ALL_RECORDINGS_SIZE - 5)
    // One that fits to the byte.
    expect(await attach(await store(video(5)))).toHaveProperty('id')
    expect(await used(t)).toBe(MAX_ALL_RECORDINGS_SIZE)
  })

  it('is there again once a recording is deleted, by hand or after 30 days', async () => {
    const { t, client, exerciseId, send, read, runJobs } = await setup()
    const id = await send()
    await send()
    await leave(t, MAX_RECORDING_SIZE - 10)
    await client.as.mutation(api.recordings.remove, { id })
    // Deleting the same one again makes no more room.
    await client.as.mutation(api.recordings.remove, { id })
    expect(await used(t)).toBe(MAX_ALL_RECORDINGS_SIZE - MAX_RECORDING_SIZE)
    expect(await client.as.mutation(api.recordings.start, { exerciseId })).toContain('http')
    await leave(t, MAX_RECORDING_SIZE - 10)
    vi.setSystemTime(START + 31 * DAY)
    await runJobs()
    expect(await read()).toMatchObject({ places: { isStorageFull: false } })
    expect(await used(t)).toBe(MAX_ALL_RECORDINGS_SIZE - MAX_RECORDING_SIZE)
  })

  it.each(['adding', 'deleting'] as const)('counts those from before there was a limit, first when %s one', async (what) => {
    const { t, client, clientId, exerciseId, send, attach, store, read } = await setup()
    const old = await t.run(async (ctx) => {
      const add = async (size: number) =>
        ctx.db.insert('recordings', { clientId, exerciseId, lineId: exerciseId, storageId: await ctx.storage.store(video(size)) })
      await add(30)
      return await add(40)
    })
    expect(await read()).toMatchObject({ places: { isStorageFull: false } })
    expect(await used(t)).toBeNull()
    if (what === 'adding') await send()
    else await client.as.mutation(api.recordings.remove, { id: old })
    expect(await used(t)).toBe(what === 'adding' ? 80 : 30)
    expect(await attach(await store(video(7)))).toHaveProperty('id')
    expect(await used(t)).toBe(what === 'adding' ? 87 : 37)
  })
})

describe('the coach', () => {
  it('answers once and can change the answer; a later coach can’t', async () => {
    const { coach, client, stranger, otherCoach, send, read, changeCoach } = await setup()
    const id = await send()
    await coach.as.mutation(api.recordings.answer, { id, text: ' Niżej ' })
    const { at } = (await read())!.recordings[0]!.answer!
    vi.setSystemTime(START + 5000)
    await coach.as.mutation(api.recordings.answer, { id, text: 'Wyżej' })
    expect((await read())!.recordings[0]!.answer).toEqual({ text: 'Wyżej', authorName: 'Ola', isMine: false, at })
    expect((await read(coach.as))!.recordings[0]!.answer).toMatchObject({ isMine: true })
    await expect(coach.as.mutation(api.recordings.answer, { id, text: ' ' })).rejects.toThrow('COMMENT_EMPTY')
    await expect(client.as.mutation(api.recordings.answer, { id, text: 'X' })).rejects.toThrow('NOT_ALLOWED')
    await expect(client.as.mutation(api.recordings.watch, { id })).rejects.toThrow('NOT_ALLOWED')
    for (const who of [stranger.as, otherCoach.as]) {
      await expect(who.mutation(api.recordings.answer, { id, text: 'X' })).rejects.toThrow('RECORDING_NOT_FOUND')
      await expect(who.mutation(api.recordings.watch, { id })).rejects.toThrow('RECORDING_NOT_FOUND')
    }
    await changeCoach(otherCoach.userId)
    await expect(coach.as.mutation(api.recordings.answer, { id, text: 'X' })).rejects.toThrow('RECORDING_NOT_FOUND')
    await expect(otherCoach.as.mutation(api.recordings.answer, { id, text: 'X' })).rejects.toThrow('NOT_YOUR_ANSWER')
  })

  it('sees which are new until one is played, on the card and by the exercise', async () => {
    const { coach, clientId, otherCoach, exerciseId, add, send, read, card, changeCoach } = await setup()
    const other = await add('Dipy')
    expect(await card()).toEqual({ new: 0, newest: null })
    const first = await send()
    const second = await send({ exerciseId: other })
    expect(await card()).toEqual({ new: 2, newest: { exerciseId: other, step: null } })
    const marked = async (who = coach.as) =>
      (await who.query(api.trainings.ofClient, { clientId, weekStart: '2026-11-30' }))!.trainings[0]!.exercises.map(
        ({ hasNewRecording }) => hasNewRecording,
      )
    expect(await marked()).toEqual([true, true])

    await coach.as.mutation(api.recordings.answer, { id: second, text: 'Dobrze' })
    expect((await card()).new).toBe(2)
    await coach.as.mutation(api.recordings.watch, { id: second })
    await coach.as.mutation(api.recordings.watch, { id: second })
    expect(await card()).toEqual({ new: 1, newest: { exerciseId, step: null } })
    expect(await marked()).toEqual([true, false])
    expect((await read(coach.as, other))!.recordings[0]!.isNew).toBe(false)

    // Watched by one coach, it isn't new to the next one.
    await changeCoach(otherCoach.userId)
    expect(await marked(otherCoach.as)).toEqual([true, false])
    await otherCoach.as.mutation(api.recordings.watch, { id: first })
    expect(await marked(otherCoach.as)).toEqual([false, false])
  })

  it('isn’t told on the card of what has left the plan, where it can’t be opened', async () => {
    const { coach, exerciseId, send, card, ids } = await setup()
    await send()
    await coach.as.mutation(api.exercises.remove, { id: exerciseId })
    expect(await card()).toEqual({ new: 0, newest: null })
    // It is still the client's.
    expect(await ids()).toHaveLength(1)
  })

  it('gets a count only up to a point', async () => {
    const { t, clientId, exerciseId, card, store } = await setup()
    const storageId = await store()
    await t.run(async (ctx) => {
      for (let count = 0; count < MAX_CARD_RECORDINGS + 5; count++) {
        await ctx.db.insert('recordings', { clientId, exerciseId, lineId: exerciseId, storageId })
      }
    })
    expect((await card()).new).toBe(MAX_CARD_RECORDINGS + 1)
  })
})

describe('an exercise in a later plan', () => {
  it('keeps the recordings of the one it was copied from', async () => {
    const { t, coach, clientId, exerciseId, send, ids, card } = await setup()
    const old = await send()
    const draft = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'client', clientId } })
    await coach.as.mutation(api.programs.confirm, { id: draft, start: 'now', today: '2026-12-01' })
    const copy = (await t.run((ctx) => ctx.db.query('exercises').collect())).find(({ lineId }) => lineId === exerciseId)!
    expect(await ids(coach.as, copy._id)).toEqual([old])
    expect(await card()).toEqual({ new: 1, newest: { exerciseId: copy._id, step: null } })
    const next = await send({ exerciseId: copy._id })
    expect(await ids(coach.as, copy._id)).toEqual([next, old])
  })

  it('opens in the week the client is at', async () => {
    const { t, coach, client, clientId, exerciseId, send, card } = await setup()
    const microcycles = ['1', '2'].map((key) => ({ key, isLighter: false }))
    const cycle = { kind: 'periodized' as const, mesocycles: [{ name: 'Siła', goal: '', microcycles }] }
    await coach.as.mutation(api.programs.setCycle, { plan: { clientId }, cycle })
    await coach.as.mutation(api.trainings.copyPrevious, { plan: { clientId }, step: '2' })
    await send()
    // The one it was sent from is still in the plan.
    expect((await card()).newest).toEqual({ exerciseId, step: '1' })
    await t.run((ctx) => ctx.db.patch('exercises', exerciseId, { endedAt: Date.now() }))
    const copy = (await t.run((ctx) => ctx.db.query('exercises').collect())).find(({ lineId }) => lineId === exerciseId)!
    expect((await card()).newest).toEqual({ exerciseId: copy._id, step: '2' })
    expect(await client.as.query(api.recordings.ofExercise, { exerciseId: copy._id })).toMatchObject({ recordings: [{}] })
  })

  it('is found on the coach’s home for many clients at once', async () => {
    const t = setupTest(true)
    const coach = savingAtOnce(t, await signInAs(t, { name: 'Ola', role: 'coach' }))
    const storageId = await t.run((ctx) => ctx.storage.store(video()))
    for (let place = 0; place < 15; place++) {
      await t.run(async (ctx) => {
        const clientId = await ctx.db.insert('users', { name: `Klient ${place}`, role: 'client' })
        await ctx.db.insert('coachings', { coachId: coach.userId, clientId })
        const training = (ended: object = {}) => ctx.db.insert('trainings', { clientId, name: 'A', color: 'a', ...ended })
        const old = await training({ endedAt: START })
        const lines: Id<'exercises'>[] = []
        for (let line = 0; line < 20; line++) lines.push(await ctx.db.insert('exercises', { ...FIELDS, trainingId: old }))
        for (let week = 0; week < 40; week++) {
          const trainingId = await training()
          for (const lineId of lines) await ctx.db.insert('exercises', { ...FIELDS, trainingId, lineId })
        }
        for (const lineId of lines) await ctx.db.insert('recordings', { clientId, exerciseId: lineId, lineId, storageId })
      })
    }
    const cards = await coach.as.query(api.coachings.board, { weekStart: '2026-11-30' })
    expect(cards.map(({ recordings }) => recordings.new)).toEqual(Array(15).fill(20))
  })

  it.each([
    ['the plan before, with copies of its exercises in this one', 16],
    ['this plan', 0],
  ])('is found on the home of a coach with all the clients there can be, from %s', async (_, copies) => {
    // Convex's limits for one function, and the part of them for these clients.
    const clients = 10
    const part = (limit: number) => Math.floor((limit * clients) / MAX_CLIENTS_SHOWN)
    const t = setupTest({ databaseQueries: part(4096), documentsRead: part(32_000) })
    const coach = savingAtOnce(t, await signInAs(t, { name: 'Ola', role: 'coach' }))
    const storageId = await t.run((ctx) => ctx.storage.store(video()))
    const cycle = { kind: 'simple' as const, repeats: 8 }
    for (let place = 0; place < clients; place++) {
      await t.run(async (ctx) => {
        const clientId = await ctx.db.insert('users', { name: `Klient ${place}`, role: 'client' })
        await ctx.db.insert('coachings', { coachId: coach.userId, clientId })
        const program = (state: 'active' | 'ended', startedOn: string) =>
          ctx.db.insert('programs', { clientId, coachId: coach.userId, state, cycle, startedOn })
        const training = (programId: Id<'programs'>) => ctx.db.insert('trainings', { clientId, programId, name: 'A', color: 'a' })
        const old = await training(await program(copies ? 'ended' : 'active', '2026-11-01'))
        const next = copies && (await program('active', '2026-12-02'))
        const weeks: Id<'trainings'>[] = []
        for (let week = 0; week < copies; week++) weeks.push(await training(next as Id<'programs'>))
        for (let line = 0; line < 5; line++) {
          const lineId = await ctx.db.insert('exercises', { ...FIELDS, trainingId: old })
          for (const trainingId of weeks) await ctx.db.insert('exercises', { ...FIELDS, trainingId, lineId })
          await ctx.db.insert('recordings', { clientId, exerciseId: lineId, lineId, storageId })
        }
      })
    }
    const cards = await coach.as.query(api.coachings.board, { weekStart: '2026-11-30' })
    expect(cards.map(({ recordings }) => recordings.new)).toEqual(Array(clients).fill(5))
  })

  it('can’t get a recording while the plan is only being prepared', async () => {
    const { t, coach, client, clientId, exerciseId, send, rows, files } = await setup()
    await send()
    const draft = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'client', clientId } })
    const copy = (await t.run((ctx) => ctx.db.query('exercises').collect())).find(({ lineId }) => lineId === exerciseId)!
    await expect(client.as.mutation(api.recordings.start, { exerciseId: copy._id })).rejects.toThrow('EXERCISE_NOT_FOUND')
    // Deleting such a plan deletes its exercises for good, and no recording or file with them.
    await coach.as.mutation(api.programs.remove, { id: draft })
    expect(await rows()).toHaveLength(1)
    expect(await files()).toHaveLength(1)
  })
})

describe('the jobs', () => {
  it('delete a recording with its file after 30 days, and until then it is only refused', async () => {
    const { coach, send, read, ids, card, rows, files, runJobs } = await setup()
    const old = await send()
    vi.setSystemTime(START + DAY)
    const recent = await send()
    vi.setSystemTime(START + 30 * DAY - 60_000)
    await runJobs()
    expect(await ids()).toEqual([recent, old])

    vi.setSystemTime(START + 30 * DAY + 60_000)
    expect(await ids()).toEqual([recent])
    expect((await read())!.places!.used).toBe(1)
    expect((await card()).new).toBe(1)
    await expect(coach.as.mutation(api.recordings.watch, { id: old })).rejects.toThrow('RECORDING_NOT_FOUND')
    await expect(coach.as.mutation(api.recordings.answer, { id: old, text: 'X' })).rejects.toThrow('RECORDING_NOT_FOUND')
    expect(await rows()).toHaveLength(2)
    await runJobs()
    await runJobs()
    expect((await rows()).map(({ _id }) => _id)).toEqual([recent])
    expect(await files()).toHaveLength(1)
  })

  it('go on in batches, and over what a failure left half done', async () => {
    const { t, clientId, exerciseId, rows, files, runJobs } = await setup()
    await t.run(async (ctx) => {
      for (let count = 0; count < 230; count++) {
        const storageId = await ctx.storage.store(video(1))
        await ctx.db.insert('recordings', { clientId, exerciseId, lineId: exerciseId, storageId })
        // Someone deleted this file by hand.
        if (count === 3) await ctx.storage.delete(storageId)
      }
    })
    vi.setSystemTime(START + 31 * DAY)
    await runJobs()
    expect(await rows()).toEqual([])
    expect(await files()).toEqual([])
  })

  it('delete files no recording has within a day, and leave the others and those just sent', async () => {
    const { t, send, store, files, runJobs } = await setup()
    await t.run(async (ctx) => {
      for (let count = 0; count < 150; count++) await ctx.storage.store(video(1))
    })
    await send()
    const [kept] = (await files()).slice(-1)
    vi.setSystemTime(START + 18 * 60 * 60 * 1000)
    const recent = await store()
    await runJobs()
    expect(await files()).toEqual([kept, recent])
    await runJobs()
    expect(await files()).toEqual([kept, recent])
  })

  it('know every table that has files', () => {
    const withFiles = Object.entries(schema.tables)
      .filter(([, table]) => JSON.stringify((table.validator as unknown as { json: unknown }).json).includes('"_storage"'))
      .map(([name]) => name)
    // A new one has to be added to `isFileUsed` in model/recordings.ts, or its files are deleted.
    expect(withFiles).toEqual(['recordings'])
  })
})
