import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { MAX_VISIT_TEXT } from './model/visits'
import { setupTest, signInAs } from './test.setup'

type Caller = Awaited<ReturnType<typeof signInAs>>['as']
type Fields = { date?: string; kind?: 'consultation' | 'massage'; done?: string; next?: string; isPublic?: boolean }

async function setup() {
  const t = setupTest()
  const coach = await signInAs(t, { name: 'Ola', role: 'coach' })
  const client = await signInAs(t, { name: 'Marek Lis', role: 'client' })
  const clientId = client.userId
  const coachingId = await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId, name: 'Marek Siłownia' }))
  const add = (fields: Fields = {}, as: Caller = coach.as) =>
    as.mutation(api.visits.create, {
      clientId,
      date: '2026-12-01',
      kind: 'consultation',
      done: 'Rozmowa',
      next: '',
      isPublic: false,
      ...fields,
    })
  const list = (as: Caller = coach.as, numItems = 10) =>
    as.query(api.visits.ofClient, { clientId, paginationOpts: { numItems, cursor: null } })
  const listShared = (as: Caller = client.as, numItems = 10, cursor: string | null = null) =>
    as.query(api.visits.mine, { paginationOpts: { numItems, cursor } })
  /** Ends the coaching, and gives the client another coach. */
  const changeCoach = async () => {
    const next = await signInAs(t, { name: 'Jan', role: 'coach' })
    await t.run(async (ctx) => {
      await ctx.db.patch('coachings', coachingId, { endedAt: 1 })
      await ctx.db.insert('coachings', { coachId: next.userId, clientId })
    })
    return next
  }
  return { t, coach, client, clientId, add, list, listShared, changeCoach }
}
const texts = ({ page }: { page: { done: string }[] }) => page.map(({ done }) => done)

describe('a client’s visits', () => {
  it('are listed for the coach by their day, the newest first, and of one day the last written first', async () => {
    const { coach, clientId, add, list } = await setup()
    await add({ date: '2026-12-05', done: 'B' })
    await add({ date: '2026-12-05', done: 'C' })
    await add({ date: '2026-12-01', done: ' A ', next: ' Kolano ', kind: 'massage', isPublic: true })
    const { page } = await list()
    expect(page).toMatchObject([
      { date: '2026-12-05', done: 'C', next: '', isPublic: false },
      { date: '2026-12-05', done: 'B' },
      { date: '2026-12-01', kind: 'massage', done: 'A', next: 'Kolano', isPublic: true },
    ])
    expect(await coach.as.query(api.visits.last, { clientId })).toEqual({ date: '2026-12-05', kind: 'consultation', done: 'C' })
    expect(await coach.as.query(api.visits.about, { clientId })).toEqual({
      id: clientId, name: 'Marek Siłownia', firstName: 'Marek',
    })
    expect(await list(coach.as, 2)).toMatchObject({ page: [{ done: 'C' }, { done: 'B' }], isDone: false })
  })

  it('change only in what is given, and can be deleted for good', async () => {
    const { coach, add, list } = await setup()
    const id = await add({ next: 'Kolano' })
    await coach.as.mutation(api.visits.update, { id, isPublic: true })
    await coach.as.mutation(api.visits.update, { id, date: '2026-11-30', kind: 'massage' })
    expect((await list()).page).toMatchObject([
      { id, date: '2026-11-30', kind: 'massage', done: 'Rozmowa', next: 'Kolano', isPublic: true },
    ])
    await coach.as.mutation(api.visits.update, { id, done: ' Masaż ', next: ' ' })
    expect((await list()).page).toMatchObject([{ done: 'Masaż', next: '', isPublic: true }])

    await coach.as.mutation(api.visits.remove, { id })
    expect((await list()).page).toEqual([])
    await expect(coach.as.mutation(api.visits.remove, { id })).rejects.toThrow('VISIT_NOT_FOUND')
    await expect(coach.as.mutation(api.visits.update, { id, done: 'X' })).rejects.toThrow('VISIT_NOT_FOUND')
  })

  it('need what was done, texts that aren’t too long, and a real day that has come', async () => {
    const { coach, add, list } = await setup()
    const long = 'x'.repeat(MAX_VISIT_TEXT + 1)
    const later = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const wrong: [Fields, string][] = [
      [{ done: '  ' }, 'VISIT_EMPTY'],
      [{ done: long }, 'TOO_LONG'],
      [{ next: long }, 'TOO_LONG'],
      [{ date: '2026-02-30' }, 'INVALID_DATE'],
      [{ date: later }, 'INVALID_DATE'],
      [{ date: '0026-12-01' }, 'INVALID_DATE'],
    ]
    for (const [fields, error] of wrong) await expect(add(fields)).rejects.toThrow(error)
    const id = await add({ done: 'x'.repeat(MAX_VISIT_TEXT) })
    for (const [fields, error] of wrong) {
      await expect(coach.as.mutation(api.visits.update, { id, ...fields })).rejects.toThrow(error)
    }
    expect((await list()).page).toHaveLength(1)
  })
})

describe('what the client gets', () => {
  it('is only the date, the kind and what was done of the public ones', async () => {
    const { client, add, listShared } = await setup()
    const id = await add({ kind: 'massage', done: 'Plecy', next: 'Tajne', isPublic: true })
    await add({ date: '2026-12-10', done: 'Tajne', next: 'Tajne' })
    // The whole answer, so that nothing more can slip in.
    expect((await listShared()).page).toEqual([{ id, date: '2026-12-01', kind: 'massage', done: 'Plecy' }])
    expect(await client.as.query(api.visits.myLast, {})).toEqual({ date: '2026-12-01', kind: 'massage', done: 'Plecy' })
  })

  it('has no gaps where the private ones are, in the pages either', async () => {
    const { add, listShared } = await setup()
    for (let day = 1; day <= 9; day++) await add({ date: `2026-12-0${day}`, done: String(day), isPublic: day % 3 === 0 })
    const first = await listShared(undefined, 2)
    expect(texts(first)).toEqual(['9', '6'])
    expect(first.isDone).toBe(false)
    const second = await listShared(undefined, 2, first.continueCursor)
    expect(texts(second)).toEqual(['3'])
    expect(second.isDone).toBe(true)
  })

  it('is the same with only private visits as with none', async () => {
    const { t, client, add, listShared } = await setup()
    const other = await signInAs(t, { role: 'client' })
    await add({ next: 'Kolano' })
    expect(await client.as.query(api.visits.myLast, {})).toBeNull()
    expect(await listShared()).toEqual(await listShared(other.as))
  })

  it('goes away when the coach makes it private, and comes with the switch', async () => {
    const { coach, client, add, listShared } = await setup()
    const id = await add()
    await coach.as.mutation(api.visits.update, { id, isPublic: true })
    expect((await listShared()).page).toHaveLength(1)
    await coach.as.mutation(api.visits.update, { id, isPublic: false })
    expect((await listShared()).page).toEqual([])
    expect(await client.as.query(api.visits.myLast, {})).toBeNull()
  })
})

describe('who may read and change visits', () => {
  /** Nothing to read in the coach's lists, and no change goes through. */
  const refuses = async (all: Awaited<ReturnType<typeof setup>>, as: Caller, ids: Id<'visits'>[], errors: { add: string; change: string }) => {
    const { t, clientId, add, list } = all
    const stored = () => t.run((ctx) => ctx.db.query('visits').collect())
    const before = await stored()
    expect((await list(as)).page).toEqual([])
    expect(await as.query(api.visits.last, { clientId })).toBeNull()
    await expect(add({}, as)).rejects.toThrow(errors.add)
    for (const id of ids) {
      await expect(as.mutation(api.visits.update, { id, done: 'X' })).rejects.toThrow(errors.change)
      await expect(as.mutation(api.visits.update, { id, isPublic: true })).rejects.toThrow(errors.change)
      await expect(as.mutation(api.visits.remove, { id })).rejects.toThrow(errors.change)
    }
    expect(await stored()).toEqual(before)
  }
  const withVisits = async () => {
    const all = await setup()
    const ids = [await all.add({ done: 'Publiczna', isPublic: true }), await all.add({ done: 'Prywatna' })]
    return { ...all, ids }
  }

  it('is not the client, who can’t tell a private visit from one that isn’t there', async () => {
    const all = await withVisits()
    const { coach, client, ids, clientId } = all
    await refuses(all, client.as, ids, { add: 'NOT_ALLOWED', change: 'VISIT_NOT_FOUND' })
    expect(await client.as.query(api.visits.about, { clientId })).toBeNull()

    const answer = (id: Id<'visits'>) => client.as.mutation(api.visits.remove, { id }).catch((error: unknown) => String(error))
    const whenPrivate = await answer(ids[1]!)
    await coach.as.mutation(api.visits.remove, { id: ids[1]! })
    expect(await answer(ids[1]!)).toBe(whenPrivate)
  })

  it('is no other client or coach, nor anyone signed out', async () => {
    const all = await withVisits()
    const { t, clientId, ids, listShared } = all
    for (const role of ['coach', 'client'] as const) {
      const { as } = await signInAs(t, { role })
      await refuses(all, as, ids, { add: 'NOT_YOUR_CLIENT', change: 'VISIT_NOT_FOUND' })
      expect((await listShared(as)).page).toEqual([])
      expect(await as.query(api.visits.myLast, {})).toBeNull()
      expect(await as.query(api.visits.about, { clientId })).toBeNull()
    }
    const paginationOpts = { numItems: 10, cursor: null }
    expect((await t.query(api.visits.mine, { paginationOpts })).page).toEqual([])
    expect((await t.query(api.visits.ofClient, { clientId, paginationOpts })).page).toEqual([])
    expect(await t.query(api.visits.myLast, {})).toBeNull()
    expect(await t.query(api.visits.last, { clientId })).toBeNull()
    expect(await t.query(api.visits.about, { clientId })).toBeNull()
    const fields = { clientId, date: '2026-12-01', kind: 'massage' as const, done: 'X', next: '', isPublic: true }
    await expect(t.mutation(api.visits.create, fields)).rejects.toThrow('NOT_YOUR_CLIENT')
    for (const id of ids) {
      await expect(t.mutation(api.visits.update, { id, isPublic: true })).rejects.toThrow('VISIT_NOT_FOUND')
      await expect(t.mutation(api.visits.remove, { id })).rejects.toThrow('VISIT_NOT_FOUND')
    }
    expect(texts(await all.list())).toEqual(['Prywatna', 'Publiczna'])
    expect(await all.coach.as.query(api.visits.about, { clientId: 'nobody' })).toBeNull()
  })

  it('is neither the former coach nor the new one for the former’s visits; the client keeps the public ones', async () => {
    const all = await withVisits()
    const { t, coach, client, clientId, ids, add, list, listShared } = all
    const next = await all.changeCoach()
    await refuses(all, coach.as, ids, { add: 'NOT_YOUR_CLIENT', change: 'NOT_YOUR_CLIENT' })
    expect((await list(next.as)).page).toEqual([])
    expect(await next.as.query(api.visits.last, { clientId })).toBeNull()
    for (const id of ids) {
      await expect(next.as.mutation(api.visits.update, { id, isPublic: true })).rejects.toThrow('VISIT_NOT_FOUND')
      await expect(next.as.mutation(api.visits.remove, { id })).rejects.toThrow('VISIT_NOT_FOUND')
    }

    await add({ date: '2026-12-20', done: 'Nowa', isPublic: true }, next.as)
    expect(texts(await list(next.as))).toEqual(['Nowa'])
    expect(texts(await listShared())).toEqual(['Nowa', 'Publiczna'])

    // Without any coach, too.
    await t.run(async (ctx) => {
      const coachings = await ctx.db.query('coachings').collect()
      for (const { _id } of coachings) await ctx.db.patch('coachings', _id, { endedAt: 1 })
    })
    expect(texts(await listShared())).toEqual(['Nowa', 'Publiczna'])
    expect(await client.as.query(api.visits.myLast, {})).toMatchObject({ done: 'Nowa' })
  })
})
