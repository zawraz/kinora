import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import type { Numbers, TestKey } from './model/tests'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

type Caller = Awaited<ReturnType<typeof signInAs>>['as']
const DAY = '2026-12-05'
const TALK = { pulse: 148, speed: 105 }

async function setup() {
  const t = setupTest()
  const coach = savingAtOnce(t, await signInAs(t, { name: 'Ola Nowak', role: 'coach' }))
  const client = await signInAs(t, { name: 'Marek Lis', role: 'client' })
  const clientId = client.userId
  const coachingId = await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const save = (
    test: TestKey,
    date: string,
    numbers: Numbers,
    as: Caller = client.as,
    seen: { id: Id<'testResults'>; numbers: Numbers } | null = null,
  ) => as.mutation(api.tests.save, { clientId, test, date, numbers, seen })
  const list = async (test: TestKey, as: Caller = client.as) =>
    (await as.query(api.tests.entries, { clientId, test, paginationOpts: { numItems: 10, cursor: null } })).page
  return { t, coach, client, clientId, coachingId, save, list }
}

describe('a client’s test results', () => {
  it('are kept for each test by the day, whoever enters them and in whatever order', async () => {
    const { coach, client, clientId, save, list } = await setup()
    expect(await client.as.query(api.tests.lastDay, { clientId })).toBeNull()
    await save('mas', '2026-12-19', { distance: 1420 })
    await save('mas', '2026-06-27', { distance: 1290 })
    await save('mas', '2026-10-24', { distance: 1360 }, coach.as)
    await save('talk', DAY, TALK, coach.as)
    for (const { as } of [coach, client]) {
      expect((await list('mas', as)).map(({ numbers }) => numbers.distance)).toEqual([1420, 1360, 1290])
      expect(await as.query(api.tests.graph, { clientId, test: 'mas' })).toEqual([
        { day: '2026-06-27', numbers: { distance: 1290 } },
        { day: '2026-10-24', numbers: { distance: 1360 } },
        { day: '2026-12-19', numbers: { distance: 1420 } },
      ])
      expect(await as.query(api.tests.latest, { clientId })).toMatchObject([
        { test: 'talk', last: { date: DAY, numbers: TALK }, before: null },
        { test: 'threshold', last: null, before: null },
        { test: 'mas', last: { date: '2026-12-19' }, before: { date: '2026-10-24' } },
      ])
      expect(await as.query(api.tests.lastDay, { clientId })).toBe('2026-12-19')
    }
  })

  it('have one a day of each test, replaced only when it was seen', async () => {
    const { t, coach, client, clientId, save, list } = await setup()
    const id = await save('talk', DAY, TALK)
    // Another test of the same day is another result.
    await save('mas', DAY, { distance: 1420 })
    expect(await coach.as.query(api.tests.onDay, { clientId, test: 'talk', date: DAY })).toEqual({ id, date: DAY, numbers: TALK })
    const better = { pulse: 150, speed: 110 }
    await expect(save('talk', DAY, better, coach.as)).rejects.toThrow('DAY_TAKEN')
    await expect(save('talk', DAY, better, coach.as, { id, numbers: { ...TALK, pulse: 147 } })).rejects.toThrow('DAY_TAKEN')
    expect(await save('talk', DAY, better, coach.as, { id, numbers: TALK })).toBe(id)
    expect(await list('talk')).toMatchObject([{ id, numbers: better }])
    expect(await t.run((ctx) => ctx.db.get('testResults', id))).toMatchObject({ authorId: coach.userId })
    expect(await client.as.query(api.tests.byId, { id })).toEqual({ id, date: DAY, numbers: better })
  })

  it('are corrected by both, unless they changed meanwhile or the day is taken', async () => {
    const { t, coach, client, save, list } = await setup()
    const id = await save('mas', DAY, { distance: 1420 })
    await save('mas', '2026-12-07', { distance: 1430 })
    const seen = { date: DAY, numbers: { distance: 1420 } }
    const update = (as: Caller, change: { date?: string; numbers?: Numbers; seen: typeof seen }) => as.mutation(api.tests.update, { id, ...change })
    await update(coach.as, { numbers: { distance: 1410 }, seen })
    expect(await t.run((ctx) => ctx.db.get('testResults', id))).toMatchObject({ authorId: client.userId })
    await expect(update(client.as, { numbers: { distance: 1400 }, seen })).rejects.toThrow('RESULT_CHANGED')
    const now = { date: DAY, numbers: { distance: 1410 } }
    await expect(update(client.as, { date: '2026-12-07', seen: now })).rejects.toThrow('DAY_TAKEN')
    await expect(update(client.as, { numbers: { distance: 1415 }, seen: now })).rejects.toThrow('INVALID_RESULT')
    await update(client.as, { date: '2026-12-08', seen: now })
    expect((await list('mas')).map(({ date }) => date)).toEqual(['2026-12-08', '2026-12-07'])
    expect(await coach.as.mutation(api.tests.remove, { id })).toBe(true)
    expect(await list('mas')).toHaveLength(1)
    expect(await client.as.mutation(api.tests.remove, { id })).toBe(false)
    await expect(update(client.as, { seen: now })).rejects.toThrow('RESULT_NOT_FOUND')
  })

  it('must be able to be true', async () => {
    const { save } = await setup()
    await expect(save('mas', DAY, { distance: 1425 })).rejects.toThrow('INVALID_RESULT')
    await expect(save('talk', DAY, { pulse: 148 })).rejects.toThrow('INVALID_RESULT')
    for (const date of ['0026-12-05', '2026-13-01', '2999-01-01']) await expect(save('talk', date, TALK)).rejects.toThrow('INVALID_DATE')
  })

  it('are nobody else’s: not a stranger’s, another client’s nor a former coach’s', async () => {
    const { t, coach, client, clientId, coachingId, save, list } = await setup()
    const id = await save('talk', DAY, TALK)
    const stranger = savingAtOnce(t, await signInAs(t, { name: 'Jan Kos', role: 'coach' }))
    const other = await signInAs(t, { name: 'Ewa Lis', role: 'client' })
    await t.run((ctx) => ctx.db.patch('coachings', coachingId, { endedAt: 1 }))
    for (const { as } of [stranger, other, coach]) {
      expect(await as.query(api.tests.latest, { clientId })).toEqual([])
      expect(await as.query(api.tests.lastDay, { clientId })).toBeNull()
      expect(await as.query(api.tests.onDay, { clientId, test: 'talk', date: DAY })).toBeNull()
      expect(await as.query(api.tests.byId, { id })).toBeNull()
      expect(await as.query(api.tests.graph, { clientId, test: 'talk' })).toEqual([])
      expect(await list('talk', as)).toEqual([])
      await expect(save('talk', '2026-12-06', TALK, as)).rejects.toThrow('NOT_YOUR_CLIENT')
      await expect(as.mutation(api.tests.update, { id, date: '2026-12-06', seen: { date: DAY, numbers: TALK } })).rejects.toThrow('RESULT_NOT_FOUND')
      expect(await as.mutation(api.tests.remove, { id })).toBe(false)
    }
    expect(await client.as.query(api.tests.latest, { clientId: 'nobody' })).toEqual([])
    // The next coach goes on with them.
    await t.run((ctx) => ctx.db.insert('coachings', { coachId: stranger.userId, clientId }))
    expect(await list('talk', stranger.as)).toMatchObject([{ id, numbers: TALK }])
  })
})

describe('the levels of endurance trainings', () => {
  const page = (as: Caller, clientId: Id<'users'>) => as.query(api.trainings.ofClient, { clientId, weekStart: '2026-12-01' })

  it('go by the latest test, each by what it measures, and by a training without one', async () => {
    const { coach, client, clientId, save } = await setup()
    expect((await page(coach.as, clientId))?.tests).toEqual({})
    await save('talk', '2026-12-19', TALK)
    // Entered later, but older.
    await save('talk', DAY, { pulse: 140, speed: 100 })
    await save('mas', DAY, { distance: 1420 })
    expect((await page(coach.as, clientId))?.tests).toEqual({
      easy: { test: 'talk', date: '2026-12-19', pulse: 148, pace: 343 },
      mas: { test: 'mas', date: DAY, pace: 211 },
    })

    const parts = (['easy', 'threshold'] as const).map((level) => ({ role: 'main' as const, level, seconds: 600 }))
    const id = await coach.as.mutation(api.endurance.create, { plan: { clientId }, name: 'Bieg', parts })
    const done = { planned: parts, parts: [{ seconds: 600, meters: 1500 }, { seconds: 600, meters: 2000 }] }
    await client.as.mutation(api.endurance.save, { id, step: '1', date: DAY, done, isComplete: false })
    expect((await page(client.as, clientId))?.paces).toEqual({ easy: 343, threshold: 300, mas: 211 })
  })

  it('are in a plan prepared for the client too, and leave the pulse the coach typed in', async () => {
    const { coach, clientId, save } = await setup()
    const parts = [{ role: 'main' as const, level: 'easy' as const, seconds: 600, pulse: { from: 130, to: 135 } }]
    await coach.as.mutation(api.endurance.create, { plan: { clientId }, name: 'Bieg', parts })
    await save('talk', DAY, TALK)
    expect((await page(coach.as, clientId))?.trainings[0]?.endurance?.parts).toEqual(parts)
    const id = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'scratch' } })
    expect((await coach.as.query(api.programs.prepared, { id }))?.tests).toMatchObject({ easy: { pulse: 148 } })
  })
})
