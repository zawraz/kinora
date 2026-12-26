import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { MAX_CLIENT_TESTS, MAX_HOW, MAX_OWN_TESTS, type TestFields } from './model/ownTests'
import type { Numbers, TestId } from './model/tests'
import { setupTest, signInAs } from './test.setup'

type Caller = Awaited<ReturnType<typeof signInAs>>['as']
const DAY = '2026-12-05'
const FIELDS: TestFields = {
  how: 'Dwa odważniki po 32 kg.',
  measures: [
    { what: 'distance', unit: 'm' },
    { what: 'time', unit: 's' },
  ],
  decides: { what: 'distance', isLessBetter: false },
}
const WALK = { name: 'Spacer farmera', ...FIELDS }
const LIGHTER = { ...FIELDS, how: 'Dwa odważniki po 28 kg.' }

async function setup() {
  const t = setupTest()
  const coach = await signInAs(t, { name: 'Ola Nowak', role: 'coach' })
  const client = await signInAs(t, { name: 'Marek Lis', role: 'client' })
  const clientId = client.userId
  const coachingId = await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const create = (as: Caller = coach.as) => as.mutation(api.ownTests.create, { fields: WALK })
  const add = (ownId: Id<'ownTests'>, fields = LIGHTER, as: Caller = coach.as) => as.mutation(api.clientTests.add, { clientId, ownId, fields })
  const save = (test: TestId, date: string, numbers: Numbers, as: Caller = client.as) =>
    as.mutation(api.tests.save, { clientId, test, date, numbers, seen: null })
  const ofClient = async (as: Caller = client.as) =>
    (await as.query(api.tests.latest, { clientId })).filter(({ own }) => own !== null)
  /** Ends the coaching and gives the client a new coach. */
  const changeCoach = async () => {
    const next = await signInAs(t, { name: 'Jan Kos', role: 'coach' })
    await t.run(async (ctx) => {
      await ctx.db.patch('coachings', coachingId, { endedAt: 1 })
      await ctx.db.insert('coachings', { coachId: next.userId, clientId })
    })
    return next
  }
  return { t, coach, client, clientId, create, add, save, ofClient, changeCoach }
}

describe('a coach’s own tests', () => {
  it('are kept for them, and seen by nobody else, their client too', async () => {
    const { t, coach, client, create, ofClient } = await setup()
    const id = await create()
    expect(await coach.as.query(api.ownTests.list, {})).toEqual([{ id, ...WALK }])
    const stranger = await signInAs(t, { name: 'Jan Kos', role: 'coach' })
    for (const { as } of [stranger, client]) expect(await as.query(api.ownTests.list, {})).toEqual([])
    expect(await t.query(api.ownTests.list, {})).toEqual([])
    expect(await ofClient()).toEqual([])
    await expect(create(client.as)).rejects.toThrow('NOT_A_COACH')
  })

  it('need a name, how to do them, and something from the list that decides', async () => {
    const { coach } = await setup()
    const create = (change: Partial<typeof WALK>) => coach.as.mutation(api.ownTests.create, { fields: { ...WALK, ...change } })
    await expect(create({ name: '  ' })).rejects.toThrow('NAME_MISSING')
    await expect(create({ how: '  ' })).rejects.toThrow('HOW_MISSING')
    await expect(create({ how: 'a'.repeat(MAX_HOW + 1) })).rejects.toThrow('TOO_LONG')
    const wrong: Partial<typeof WALK>[] = [
      { measures: [] },
      { measures: [{ what: 'time', unit: 's' }] },
      { measures: [{ what: 'distance' }] },
      { measures: [{ what: 'distance', unit: 'min' }] },
      { measures: [{ what: 'distance', unit: 'm' }, { what: 'reps', unit: 'm' }] },
      { measures: [{ what: 'distance', unit: 'm' }, { what: 'distance', unit: 'km' }] },
    ]
    for (const change of wrong) await expect(create(change)).rejects.toThrow('INVALID_TEST')
    // Always in the order of the list, without the spaces around the words.
    await create({ name: ' Sanki ', measures: [{ what: 'weight' }, { what: 'time', unit: 'min' }], decides: { what: 'time', isLessBetter: true } })
    expect(await coach.as.query(api.ownTests.list, {})).toMatchObject([
      { name: 'Sanki', measures: [{ what: 'time', unit: 'min' }, { what: 'weight' }] },
    ])
  })

  it('are limited in number', async () => {
    const { t, coach, create } = await setup()
    await t.run(async (ctx) => {
      for (let i = 0; i < MAX_OWN_TESTS; i++) await ctx.db.insert('ownTests', { coachId: coach.userId, ...WALK })
    })
    await expect(create()).rejects.toThrow('TOO_MANY_TESTS')
  })
})

describe('a client’s copy', () => {
  it('is there once it is added, and lives apart from the coach’s test', async () => {
    const { t, coach, create, add, ofClient } = await setup()
    const ownId = await create()
    const id = await add(ownId)
    expect(await ofClient()).toEqual([{ test: id, last: null, before: null, own: { name: WALK.name, ...LIGHTER, isMine: false } }])
    expect(await ofClient(coach.as)).toMatchObject([{ own: { isMine: true } }])
    expect(await coach.as.query(api.ownTests.list, {})).toEqual([{ id: ownId, ...WALK }])

    const heavier = { ...LIGHTER, how: 'Dwa odważniki po 36 kg.' }
    await coach.as.mutation(api.clientTests.update, { id, fields: heavier, seen: LIGHTER })
    expect(await coach.as.query(api.ownTests.list, {})).toEqual([{ id: ownId, ...WALK }])
    // Whatever happens to the coach's test, the client's stays.
    await t.run((ctx) => ctx.db.delete('ownTests', ownId))
    expect(await ofClient()).toMatchObject([{ test: id, own: heavier }])
    expect(await t.run((ctx) => ctx.db.get('clientTests', id))).not.toHaveProperty('ownId')
  })

  it('is changed only by the coach of now, unless it changed meanwhile', async () => {
    const { t, coach, client, create, add, save, ofClient, changeCoach } = await setup()
    const ownId = await create()
    const id = await add(ownId)
    await save(id, DAY, { distance: 85, time: 72 })
    const update = (as: Caller, fields = FIELDS, seen = LIGHTER) => as.mutation(api.clientTests.update, { id, fields, seen })
    await expect(update(client.as)).rejects.toThrow('TEST_NOT_FOUND')
    await expect(add(ownId, LIGHTER, client.as)).rejects.toThrow('NOT_ALLOWED')
    await expect(update(coach.as, FIELDS, FIELDS)).rejects.toThrow('TEST_CHANGED')
    await expect(update(coach.as, { ...FIELDS, measures: [] })).rejects.toThrow('INVALID_TEST')

    const next = await changeCoach()
    const stranger = await signInAs(t, { name: 'Ewa Kot', role: 'coach' })
    for (const { as } of [coach, stranger]) {
      await expect(update(as)).rejects.toThrow('TEST_NOT_FOUND')
      await expect(add(ownId, LIGHTER, as)).rejects.toThrow('NOT_YOUR_CLIENT')
      expect(await ofClient(as)).toEqual([])
    }
    // The new coach goes on with it, but it isn't one of theirs, and nor is the test it was made from.
    expect(await ofClient(next.as)).toMatchObject([{ last: { numbers: { distance: 85 } }, own: { isMine: false } }])
    await expect(add(ownId, LIGHTER, next.as)).rejects.toThrow('TEST_NOT_FOUND')
    await update(next.as)
    expect(await ofClient()).toMatchObject([{ own: FIELDS }])
  })

  it('is limited in number, and the page reads two results of each', async () => {
    const { t, coach, clientId, create, add, ofClient } = await setup()
    const ownId = await create()
    await t.run(async (ctx) => {
      for (let i = 0; i < MAX_CLIENT_TESTS; i++) {
        const test = await ctx.db.insert('clientTests', { clientId, authorId: coach.userId, ...WALK })
        for (const day of ['01', '02', '03', '04'])
          await ctx.db.insert('testResults', { clientId, test, date: `2026-12-${day}`, numbers: { distance: 80, time: 60 }, authorId: clientId })
      }
    })
    await expect(add(ownId)).rejects.toThrow('TOO_MANY_TESTS')
    expect(await ofClient()).toHaveLength(MAX_CLIENT_TESTS)
  })
})

describe('results of a client’s copy', () => {
  it('are entered by both, and need everything that is ticked', async () => {
    const { coach, client, clientId, create, add, save, ofClient } = await setup()
    const id = await add(await create())
    await save(id, DAY, { distance: 95, time: 80 })
    await save(id, '2026-12-19', { distance: 85, time: 72 }, coach.as)
    expect(await ofClient()).toMatchObject([{ last: { numbers: { distance: 85, time: 72 } }, before: { numbers: { distance: 95 } } }])
    expect(await client.as.query(api.tests.lastDay, { clientId })).toBe('2026-12-19')
    await expect(save(id, '2026-12-20', { distance: 85 })).rejects.toThrow('INVALID_RESULT')
    await expect(save(id, '2026-12-20', { distance: 85, time: 72, reps: 3 })).rejects.toThrow('INVALID_RESULT')
  })

  it('are never of a test of another client', async () => {
    const { t, coach, create, add, save } = await setup()
    const id = await add(await create())
    const other = await signInAs(t, { name: 'Ewa Lis', role: 'client' })
    await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId: other.userId }))
    for (const { as } of [other, coach]) {
      await expect(
        as.mutation(api.tests.save, { clientId: other.userId, test: id, date: DAY, numbers: { distance: 85, time: 72 }, seen: null }),
      ).rejects.toThrow('TEST_NOT_FOUND')
    }
    await save(id, DAY, { distance: 85, time: 72 })
    expect(await other.as.query(api.tests.graph, { clientId: other.userId, test: id })).toEqual([])
  })

  it('keep a number that is no longer measured, and can get one that is now', async () => {
    const { coach, client, clientId, create, add, save } = await setup()
    const id = await add(await create())
    const before = { distance: 85, time: 72 }
    const result = await save(id, DAY, before)
    const fields: TestFields = {
      ...LIGHTER,
      measures: [{ what: 'distance', unit: 'km' }, { what: 'weight' }],
      decides: { what: 'weight', isLessBetter: false },
    }
    await coach.as.mutation(api.clientTests.update, { id, fields, seen: LIGHTER })
    expect(await client.as.query(api.tests.byId, { id: result })).toMatchObject({ numbers: before })

    const update = (numbers: Numbers, seen: Numbers) =>
      client.as.mutation(api.tests.update, { id: result, numbers, seen: { date: DAY, numbers: seen } })
    await expect(update({ distance: 90 }, before)).rejects.toThrow('INVALID_RESULT')
    await expect(update({ ...before, reps: 3 }, before)).rejects.toThrow('INVALID_RESULT')
    await update({ distance: 90, time: 72 }, before)
    await update({ distance: 90, time: 72, weight: 560 }, { distance: 90, time: 72 })
    // A new one has only what is measured now.
    await expect(save(id, '2026-12-06', { distance: 90, time: 72, weight: 560 })).rejects.toThrow('INVALID_RESULT')
    await save(id, '2026-12-06', { distance: 90, weight: 560 })
    expect(await client.as.query(api.tests.graph, { clientId, test: id })).toEqual([
      { day: DAY, numbers: { distance: 90, time: 72, weight: 560 } },
      { day: '2026-12-06', numbers: { distance: 90, weight: 560 } },
    ])
  })
})
