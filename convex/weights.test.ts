import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { fromTenths, toTenths } from './model/measurements'
import { MAX_GRAPH_ENTRIES, MAX_WEIGHT, MIN_WEIGHT } from './model/weights'
import { setupTest, signInAs } from './test.setup'

type Caller = Awaited<ReturnType<typeof signInAs>>['as']

async function setup(limits = false) {
  const t = setupTest(limits)
  const coach = await signInAs(t, { name: 'Ola Nowak', role: 'coach' })
  const client = await signInAs(t, { name: 'Marek Lis', role: 'client' })
  const clientId = client.userId
  const coachingId = await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId, name: 'Marek Siłownia' }))
  const save = (date: string, kg: number, as: Caller = client.as, seen: { id: Id<'weights'>; kg: number } | null = null) =>
    as.mutation(api.weights.save, { clientId, date, kg, seen })
  const list = (as: Caller = client.as, numItems = 10, cursor: string | null = null) =>
    as.query(api.weights.entries, { clientId, paginationOpts: { numItems, cursor } })
  const graph = (from: string | null = null, as: Caller = client.as) => as.query(api.weights.graph, { clientId, from })
  /** Ends the coaching, and gives the client another coach. */
  const changeCoach = async () => {
    const next = await signInAs(t, { name: 'Jan Kos', role: 'coach' })
    await t.run(async (ctx) => {
      await ctx.db.patch('coachings', coachingId, { endedAt: 1 })
      await ctx.db.insert('coachings', { coachId: next.userId, clientId })
    })
    return next
  }
  return { t, coach, client, clientId, save, list, graph, changeCoach }
}

describe('tenths', () => {
  it('keep every number with one decimal exactly, and refuse any other', () => {
    for (let tenths = MIN_WEIGHT * 10; tenths <= MAX_WEIGHT * 10; tenths++) {
      const kg = Number(`${Math.floor(tenths / 10)}.${tenths % 10}`)
      expect(toTenths(kg, MIN_WEIGHT, MAX_WEIGHT)).toBe(tenths)
      expect(fromTenths(tenths)).toBe(kg)
    }
    // As a ruler adds them up.
    expect(toTenths(82.3 + 0.1, MIN_WEIGHT, MAX_WEIGHT)).toBe(824)
    for (const wrong of [82.45, 82.401, NaN, Infinity, -82, MIN_WEIGHT - 0.1, MAX_WEIGHT + 0.1]) {
      expect(toTenths(wrong, MIN_WEIGHT, MAX_WEIGHT)).toBeNull()
    }
  })
})

describe('a client’s weight', () => {
  it('is listed by the day, the newest first, whoever entered it and in whatever order', async () => {
    const { coach, client, clientId, save, list, graph } = await setup()
    await save('2026-12-05', 82.4)
    await save('2026-12-03', 83)
    await save('2026-12-04', 82.7, coach.as)
    expect((await list()).page).toMatchObject([
      { date: '2026-12-05', kg: 82.4, addedBy: null },
      { date: '2026-12-04', kg: 82.7, addedBy: { isMe: false, name: 'Ola Nowak' } },
      { date: '2026-12-03', kg: 83, addedBy: null },
    ])
    expect((await list(coach.as)).page[1]).toMatchObject({ addedBy: { isMe: true, name: 'Ola Nowak' } })
    expect(await graph()).toEqual({
      points: [{ day: '2026-12-03', kg: 83 }, { day: '2026-12-04', kg: 82.7 }, { day: '2026-12-05', kg: 82.4 }],
      isAll: true,
    })
    expect((await graph('2026-12-04')).points.map(({ day }) => day)).toEqual(['2026-12-04', '2026-12-05'])
    for (const { as } of [coach, client]) expect(await as.query(api.weights.last, { clientId })).toBe(82.4)
    expect(await list(client.as, 2)).toMatchObject({ page: [{ kg: 82.4 }, { kg: 82.7 }], isDone: false })
  })

  it('says whose it is, for the coach under the name they gave', async () => {
    const { coach, client, clientId } = await setup()
    expect(await coach.as.query(api.weights.about, { clientId })).toEqual({ id: clientId, name: 'Marek Siłownia', firstName: 'Marek' })
    expect(await client.as.query(api.weights.about, { clientId })).toMatchObject({ id: clientId, name: 'Marek Lis' })
  })

  it('has one entry a day: saving another replaces only the one that was seen, and it is then by whoever saved it', async () => {
    const { coach, client, clientId, save, list } = await setup()
    const id = await save('2026-12-05', 82.4)
    expect(await coach.as.query(api.weights.onDay, { clientId, date: '2026-12-05' })).toEqual({ id, kg: 82.4 })
    expect(await coach.as.query(api.weights.onDay, { clientId, date: '2026-12-06' })).toBeNull()
    await expect(save('2026-12-05', 82, coach.as)).rejects.toThrow('DAY_TAKEN')
    expect((await list()).page).toMatchObject([{ id, kg: 82.4, addedBy: null }])

    expect(await save('2026-12-05', 82, coach.as, { id, kg: 82.4 })).toBe(id)
    expect((await list()).page).toMatchObject([{ id, kg: 82, addedBy: { name: 'Ola Nowak' } }])
    // The client still saw the weight before that.
    await expect(save('2026-12-05', 81.9, client.as, { id, kg: 82.4 })).rejects.toThrow('DAY_TAKEN')
    expect((await list()).page).toMatchObject([{ id, kg: 82 }])
    await save('2026-12-05', 81.9, client.as, { id, kg: 82 })
    expect((await list()).page).toMatchObject([{ id, kg: 81.9, addedBy: null }])
    expect((await list()).page).toHaveLength(1)
    // It may have been deleted meanwhile.
    const other = await save('2026-12-06', 81.8, client.as, { id, kg: 81.9 })
    expect((await list()).page).toHaveLength(2)
    // Another entry of the same weight is not the one that was seen.
    await client.as.mutation(api.weights.remove, { id: other })
    await save('2026-12-06', 81.8)
    await expect(save('2026-12-06', 80, coach.as, { id: other, kg: 81.8 })).rejects.toThrow('DAY_TAKEN')
  })

  it('changes only in what is given, stays by whoever added it, and never moves onto another entry', async () => {
    const { coach, client, save, list } = await setup()
    const id = await save('2026-12-05', 82.4)
    await save('2026-12-07', 82.1)
    await coach.as.mutation(api.weights.update, { id, kg: 82.6, seen: { date: '2026-12-05', kg: 82.4 } })
    expect((await list()).page[1]).toMatchObject({ id, date: '2026-12-05', kg: 82.6, addedBy: null })
    // The client still saw the weight before that, or another day.
    for (const seen of [{ date: '2026-12-05', kg: 82.4 }, { date: '2026-12-04', kg: 82.6 }]) {
      await expect(client.as.mutation(api.weights.update, { id, kg: 82, seen })).rejects.toThrow('WEIGHT_CHANGED')
    }
    expect((await list()).page[1]).toMatchObject({ date: '2026-12-05', kg: 82.6 })
    await client.as.mutation(api.weights.update, { id, date: '2026-12-06', seen: { date: '2026-12-05', kg: 82.6 } })
    expect((await list()).page[1]).toMatchObject({ id, date: '2026-12-06', kg: 82.6 })
    const seen = { date: '2026-12-06', kg: 82.6 }
    // With the weight that is there, to say it.
    await expect(client.as.mutation(api.weights.update, { id, date: '2026-12-07', kg: 80, seen })).rejects.toMatchObject({
      data: { code: 'DAY_TAKEN', kg: 82.1 },
    })
    expect((await list()).page).toMatchObject([{ date: '2026-12-07', kg: 82.1 }, { date: '2026-12-06', kg: 82.6 }])
    // Its own day is not taken by another one.
    await client.as.mutation(api.weights.update, { id, date: '2026-12-06', kg: 82.5, seen })

    expect(await coach.as.query(api.weights.byId, { id })).toEqual({ date: '2026-12-06', kg: 82.5 })
    expect(await coach.as.mutation(api.weights.remove, { id })).toBe(true)
    expect(await coach.as.query(api.weights.byId, { id })).toBeNull()
    expect((await list()).page).toHaveLength(1)
    expect(await client.as.mutation(api.weights.remove, { id })).toBe(false)
    await expect(client.as.mutation(api.weights.update, { id, kg: 82, seen })).rejects.toThrow('WEIGHT_NOT_FOUND')
  })

  it('needs a weight that can be true, with one decimal, and a real day that has come', async () => {
    const { client, save, list } = await setup()
    const later = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const id = await save('2000-01-01', MAX_WEIGHT)
    const seen = { date: '2000-01-01', kg: MAX_WEIGHT }
    await save('2026-12-01', MIN_WEIGHT)
    for (const kg of [MIN_WEIGHT - 0.1, MAX_WEIGHT + 0.1, 82.45, NaN]) {
      await expect(save('2026-12-02', kg)).rejects.toThrow('INVALID_WEIGHT')
      await expect(client.as.mutation(api.weights.update, { id, kg, seen })).rejects.toThrow('INVALID_WEIGHT')
    }
    for (const date of ['2026-02-30', '1999-12-31', '0026-12-01', later, '']) {
      await expect(save(date, 82)).rejects.toThrow('INVALID_DATE')
      await expect(client.as.mutation(api.weights.update, { id, date, seen })).rejects.toThrow('INVALID_DATE')
    }
    expect((await list()).page).toHaveLength(2)
  })

  it('over many years is read within Convex’s limits, and what is left out is said', async () => {
    const { t, clientId, client, graph } = await setup(true)
    const all = MAX_GRAPH_ENTRIES + 5
    const day = (index: number) => new Date(Date.UTC(2010, 0, 1 + index)).toISOString().slice(0, 10)
    for (let from = 0; from < all; from += 1000) {
      await t.run(async (ctx) => {
        for (let index = from; index < Math.min(all, from + 1000); index++) {
          await ctx.db.insert('weights', { clientId, authorId: client.userId, date: day(index), tenths: 800 })
        }
      })
    }
    const { points, isAll } = await graph()
    expect(points).toHaveLength(MAX_GRAPH_ENTRIES)
    expect(points[0]!.day).toBe(day(5))
    expect(points.at(-1)!.day).toBe(day(all - 1))
    expect(isAll).toBe(false)
    expect(await graph(day(5))).toMatchObject({ isAll: true })
  })
})

describe('who may see and change the weight', () => {
  const seesNothing = async (all: Awaited<ReturnType<typeof setup>>, as: Caller, ids: Id<'weights'>[]) => {
    const { t, clientId, save, list, graph } = all
    const stored = () => t.run((ctx) => ctx.db.query('weights').collect())
    const before = await stored()
    expect((await list(as)).page).toEqual([])
    expect(await graph(null, as)).toEqual({ points: [], isAll: true })
    expect(await as.query(api.weights.about, { clientId })).toBeNull()
    expect(await as.query(api.weights.last, { clientId })).toBeNull()
    expect(await as.query(api.weights.onDay, { clientId, date: '2026-12-05' })).toBeNull()
    await expect(save('2026-12-08', 80, as)).rejects.toThrow('NOT_YOUR_CLIENT')
    // A taken day must not be told from a free one either.
    await expect(save('2026-12-05', 80, as)).rejects.toThrow('NOT_YOUR_CLIENT')
    for (const id of ids) {
      expect(await as.query(api.weights.byId, { id })).toBeNull()
      const seen = { date: '2026-12-05', kg: 82.4 }
      for (const change of [{ kg: 80 }, { kg: 1 }, { date: 'x' }, { date: '2026-12-06' }]) {
        await expect(as.mutation(api.weights.update, { id, seen, ...change })).rejects.toThrow('WEIGHT_NOT_FOUND')
      }
    }
    expect(await stored()).toEqual(before)
  }
  const withEntries = async () => {
    const all = await setup()
    const ids = [await all.save('2026-12-05', 82.4), await all.save('2026-12-06', 82.2, all.coach.as)]
    const gone = await all.save('2026-12-07', 82)
    await all.client.as.mutation(api.weights.remove, { id: gone })
    return { ...all, ids, tried: [...ids, gone] }
  }

  it('is no other client or coach, nor anyone signed out', async () => {
    const all = await withEntries()
    for (const role of ['coach', 'client'] as const) {
      const { as } = await signInAs(all.t, { role })
      await seesNothing(all, as, all.tried)
      for (const id of all.tried) expect(await as.mutation(api.weights.remove, { id })).toBe(false)
    }
    await seesNothing(all, all.t as unknown as Caller, all.tried)
    await expect(all.t.mutation(api.weights.remove, { id: all.ids[0]! })).rejects.toThrow('NOT_SIGNED_IN')
    expect((await all.list()).page).toHaveLength(2)
    expect(await all.coach.as.query(api.weights.about, { clientId: 'nobody' })).toBeNull()
  })

  it('is not a former coach, but the new one for all of it; the client keeps everything', async () => {
    const all = await withEntries()
    const next = await all.changeCoach()
    await seesNothing(all, all.coach.as, all.tried)
    for (const id of all.ids) expect(await all.coach.as.mutation(api.weights.remove, { id })).toBe(false)
    expect((await all.list(next.as)).page).toMatchObject([
      { kg: 82.2, addedBy: { isMe: false, name: 'Ola Nowak' } },
      { kg: 82.4, addedBy: null },
    ])
    await next.as.mutation(api.weights.update, { id: all.ids[1]!, kg: 82.3, seen: { date: '2026-12-06', kg: 82.2 } })
    expect((await all.list()).page).toMatchObject([{ kg: 82.3 }, { kg: 82.4 }])

    // Without any coach, too.
    await all.t.run(async (ctx) => {
      for (const { _id } of await ctx.db.query('coachings').collect()) await ctx.db.patch('coachings', _id, { endedAt: 1 })
    })
    expect((await all.list()).page).toHaveLength(2)
    await all.save('2026-12-09', 82)
  })
})
