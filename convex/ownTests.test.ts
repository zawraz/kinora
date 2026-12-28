import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { MAX_CLIENT_TESTS, MAX_OWN_TESTS, type TestFields } from './model/ownTests'
import { MAX_HOW } from './model/tests'
import type { Numbers, TestId } from './model/tests'
import { setupTest, signInAs } from './test.setup'

type Caller = Awaited<ReturnType<typeof signInAs>>['as']
const DAY = '2026-12-05'
const WALK: TestFields = {
  name: 'Spacer farmera',
  how: 'Dwa odważniki po 32 kg.',
  measures: [
    { what: 'distance', unit: 'm' },
    { what: 'time', unit: 's' },
  ],
  decides: { what: 'distance', isLessBetter: false },
}
const LIGHTER = { ...WALK, how: 'Dwa odważniki po 28 kg.' }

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
    expect(await ofClient()).toEqual([{ test: id, last: null, before: null, own: { ...LIGHTER, isMine: false } }])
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
    const update = (as: Caller, fields = WALK, seen = LIGHTER) => as.mutation(api.clientTests.update, { id, fields, seen })
    await expect(update(client.as)).rejects.toThrow('TEST_NOT_FOUND')
    await expect(add(ownId, LIGHTER, client.as)).rejects.toThrow('NOT_ALLOWED')
    await expect(update(coach.as, WALK, WALK)).rejects.toThrow('TEST_CHANGED')
    await expect(update(coach.as, { ...WALK, measures: [] })).rejects.toThrow('INVALID_TEST')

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
    expect(await ofClient()).toMatchObject([{ own: WALK }])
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

describe('a coach’s own test', () => {
  it('is changed by them alone, unless it changed meanwhile, and copies stay as they are', async () => {
    const { t, coach, client, create, add, ofClient } = await setup()
    const id = await create()
    await add(id)
    const changed = { ...WALK, name: ' Spacer z odważnikami ', how: 'Dwa odważniki po 40 kg.' }
    const update = (as: Caller, fields = changed, seen = WALK) => as.mutation(api.ownTests.update, { id, fields, seen })
    const stranger = await signInAs(t, { name: 'Jan Kos', role: 'coach' })
    await expect(update(stranger.as)).rejects.toThrow('TEST_NOT_FOUND')
    await expect(update(client.as)).rejects.toThrow('NOT_A_COACH')
    await expect(update(coach.as, { ...changed, name: ' ' })).rejects.toThrow('NAME_MISSING')
    await expect(update(coach.as, changed, LIGHTER)).rejects.toThrow('TEST_CHANGED')
    await expect(update(coach.as, changed, { ...WALK, name: 'Sanki' })).rejects.toThrow('TEST_CHANGED')
    await update(coach.as)
    expect(await coach.as.query(api.ownTests.list, {})).toEqual([{ id, ...changed, name: 'Spacer z odważnikami' }])
    expect(await ofClient()).toMatchObject([{ own: LIGHTER }])
  })

  it('is deleted by them alone, and copies stay with their results', async () => {
    const { t, coach, client, create, add, save, ofClient } = await setup()
    const id = await create()
    const copy = await add(id)
    await save(copy, DAY, { distance: 85, time: 72 })
    const remove = (as: Caller) => as.mutation(api.ownTests.remove, { id })
    await remove((await signInAs(t, { name: 'Jan Kos', role: 'coach' })).as)
    await expect(remove(client.as)).rejects.toThrow('NOT_A_COACH')
    expect(await coach.as.query(api.ownTests.list, {})).toHaveLength(1)
    await remove(coach.as)
    // Twice is no more than once.
    await remove(coach.as)
    expect(await coach.as.query(api.ownTests.list, {})).toEqual([])
    expect(await ofClient()).toMatchObject([{ test: copy, last: { numbers: { distance: 85 } } }])
    await expect(coach.as.mutation(api.ownTests.update, { id, fields: WALK, seen: WALK })).rejects.toThrow('TEST_NOT_FOUND')
  })
})

describe('a test taken off a client', () => {
  const takenOffIn = async (as: Caller, clientId: string) => as.query(api.clientTests.takenOff, { clientId })

  it('is gone for good when it has no results', async () => {
    const { t, coach, client, clientId, create, add, ofClient } = await setup()
    const id = await add(await create())
    const remove = (as: Caller) => as.mutation(api.clientTests.remove, { id })
    // Nobody else can, and it looks to them as if there was none.
    await remove(client.as)
    await remove((await signInAs(t, { name: 'Jan Kos', role: 'coach' })).as)
    expect(await ofClient()).toHaveLength(1)
    await remove(coach.as)
    await remove(coach.as)
    expect(await ofClient()).toEqual([])
    expect(await takenOffIn(coach.as, clientId)).toEqual([])
    expect(await t.run((ctx) => ctx.db.get('clientTests', id))).toBeNull()
  })

  it('is hidden with its results, which nobody can see or change', async () => {
    const { t, coach, client, clientId, create, add, save, ofClient } = await setup()
    const id = await add(await create())
    const numbers = { distance: 85, time: 72 }
    const result = await save(id, DAY, numbers)
    await save('talk', '2026-12-01', { pulse: 140, speed: 100 })
    await coach.as.mutation(api.clientTests.remove, { id })
    for (const { as } of [coach, client]) {
      expect(await ofClient(as)).toEqual([])
      expect(await as.query(api.tests.lastDay, { clientId })).toBe('2026-12-01')
      expect(await as.query(api.tests.byId, { id: result })).toBeNull()
      expect(await as.query(api.tests.onDay, { clientId, test: id, date: DAY })).toBeNull()
      expect(await as.query(api.tests.graph, { clientId, test: id })).toEqual([])
      const page = await as.query(api.tests.entries, { clientId, test: id, paginationOpts: { numItems: 5, cursor: null } })
      expect(page.page).toEqual([])
      await expect(save(id, '2026-12-06', numbers, as)).rejects.toThrow('TEST_NOT_FOUND')
      await expect(as.mutation(api.tests.update, { id: result, numbers, seen: { date: DAY, numbers } })).rejects.toThrow('RESULT_NOT_FOUND')
      await as.mutation(api.tests.remove, { id: result })
    }
    await expect(coach.as.mutation(api.clientTests.update, { id, fields: WALK, seen: LIGHTER })).rejects.toThrow('TEST_NOT_FOUND')
    expect(await t.run((ctx) => ctx.db.get('testResults', result))).toMatchObject({ numbers })
  })

  it('comes back with its results, adjusted, also by a new coach', async () => {
    const { t, coach, client, clientId, create, add, save, ofClient, changeCoach } = await setup()
    const id = await add(await create())
    await save(id, DAY, { distance: 85, time: 72 })
    const restore = (as: Caller, seen = LIGHTER) => as.mutation(api.clientTests.restore, { id, fields: { ...LIGHTER, name: 'Spacer' }, seen })
    // It is there.
    await expect(restore(coach.as)).rejects.toThrow('TEST_NOT_FOUND')
    await coach.as.mutation(api.clientTests.remove, { id })
    expect(await takenOffIn(coach.as, clientId)).toEqual([{ id, ...LIGHTER, isMine: true }])
    expect(await takenOffIn(client.as, clientId)).toEqual([])
    const next = await changeCoach()
    expect(await takenOffIn(coach.as, clientId)).toEqual([])
    expect(await takenOffIn(next.as, clientId)).toEqual([{ id, ...LIGHTER, isMine: false }])
    for (const { as } of [coach, client, await signInAs(t, { name: 'Ewa Kot', role: 'coach' })]) {
      await expect(restore(as)).rejects.toThrow('TEST_NOT_FOUND')
    }
    await expect(restore(next.as, WALK)).rejects.toThrow('TEST_CHANGED')
    await restore(next.as)
    expect(await ofClient()).toMatchObject([{ test: id, last: { numbers: { distance: 85 } }, own: { ...LIGHTER, name: 'Spacer' } }])
    expect(await takenOffIn(next.as, clientId)).toEqual([])
    expect(await client.as.query(api.tests.lastDay, { clientId })).toBe(DAY)
  })

  it('doesn’t count for the limit, which holds when it comes back', async () => {
    const { t, coach, clientId, create, add, save, ofClient } = await setup()
    const ownId = await create()
    const id = await add(ownId)
    await save(id, DAY, { distance: 85, time: 72 })
    await t.run(async (ctx) => {
      for (let i = 1; i < MAX_CLIENT_TESTS; i++) await ctx.db.insert('clientTests', { clientId, authorId: coach.userId, ...WALK })
    })
    await coach.as.mutation(api.clientTests.remove, { id })
    expect(await ofClient()).toHaveLength(MAX_CLIENT_TESTS - 1)
    const added = await add(ownId)
    const restore = () => coach.as.mutation(api.clientTests.restore, { id, fields: LIGHTER, seen: LIGHTER })
    await expect(restore()).rejects.toThrow('TOO_MANY_TESTS')
    await coach.as.mutation(api.clientTests.remove, { id: added })
    await restore()
    expect(await ofClient()).toHaveLength(MAX_CLIENT_TESTS)
  })
})

describe('the name of a client’s copy', () => {
  it('is the client’s own, checked like any other', async () => {
    const { coach, create, add, ofClient } = await setup()
    const ownId = await create()
    const id = await add(ownId, { ...LIGHTER, name: ' Spacer 28 kg ' })
    const named = { ...LIGHTER, name: 'Spacer 28 kg' }
    expect(await ofClient()).toMatchObject([{ own: named }])
    const update = (name: string, seen = named) => coach.as.mutation(api.clientTests.update, { id, fields: { ...LIGHTER, name }, seen })
    await expect(update('  ')).rejects.toThrow('NAME_MISSING')
    await expect(update('a'.repeat(81))).rejects.toThrow('TOO_LONG')
    await expect(update('Spacer', LIGHTER)).rejects.toThrow('TEST_CHANGED')
    await update('Spacer')
    expect(await ofClient()).toMatchObject([{ own: { name: 'Spacer' } }])
    expect(await coach.as.query(api.ownTests.list, {})).toEqual([{ id: ownId, ...WALK }])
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
