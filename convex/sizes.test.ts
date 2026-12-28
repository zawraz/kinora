import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { MAX_SIZE, MAX_SIZES_ON_GRAPH, MIN_SIZE, type Sizes } from './model/sizes'
import { setupTest, signInAs } from './test.setup'

type Caller = Awaited<ReturnType<typeof signInAs>>['as']
type Seen = { id: Id<'sizes'>; sizes: Sizes } | null

async function setup(limits = false) {
  const t = setupTest(limits)
  const coach = await signInAs(t, { name: 'Ola Nowak', role: 'coach' })
  const client = await signInAs(t, { name: 'Marek Lis', role: 'client' })
  const clientId = client.userId
  const coachingId = await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const save = (date: string, sizes: Sizes, as: Caller = client.as, seen: Seen = null) =>
    as.mutation(api.sizes.save, { clientId, date, sizes, seen })
  const list = (as: Caller = client.as, numItems = 10) =>
    as.query(api.sizes.entries, { clientId, paginationOpts: { numItems, cursor: null } })
  const graph = (as: Caller = client.as) => as.query(api.sizes.graph, { clientId })
  return { t, coach, client, clientId, coachingId, save, list, graph }
}

describe('a client’s measurements', () => {
  it('are kept as they were entered, without what was skipped, and listed by the day', async () => {
    const { coach, client, clientId, save, list, graph } = await setup()
    await save('2026-12-18', { chest: 103.2, waist: 87 }, coach.as)
    await save('2026-12-11', { chest: 103, arm: 36.1 })
    expect((await list()).page).toMatchObject([
      { date: '2026-12-18', sizes: { chest: 103.2, waist: 87 }, addedBy: { isMe: false, name: 'Ola Nowak' } },
      { date: '2026-12-11', sizes: { chest: 103, arm: 36.1 }, addedBy: null },
    ])
    expect((await list()).page[0]!.sizes).not.toHaveProperty('arm')
    // The arm isn't there on the 18th, not even with its old value.
    expect(await graph(coach.as)).toEqual({
      points: [
        { day: '2026-12-11', sizes: { chest: 103, arm: 36.1 } },
        { day: '2026-12-18', sizes: { chest: 103.2, waist: 87 } },
      ],
      isAll: true,
    })
    expect(await coach.as.query(api.sizes.last, { clientId })).toEqual({ date: '2026-12-18', addedBy: { isMe: true, name: 'Ola Nowak' } })
    await save('2026-12-19', { calf: 38 })
    expect(await client.as.query(api.sizes.last, { clientId })).toEqual({ date: '2026-12-19', addedBy: null })
  })

  it('have one entry a day: another one replaces all of it, but only the one that was seen', async () => {
    const { coach, client, clientId, save, list } = await setup()
    const first = { chest: 103.2, waist: 87 }
    const id = await save('2026-12-18', first)
    expect(await coach.as.query(api.sizes.onDay, { clientId, date: '2026-12-18' })).toEqual({ id, sizes: first })
    expect(await coach.as.query(api.sizes.onDay, { clientId, date: '2026-12-19' })).toBeNull()
    for (const seen of [null, { id, sizes: { chest: 103.2 } }, { id, sizes: { ...first, arm: 36 } }, { id, sizes: { ...first, waist: 86 } }]) {
      await expect(save('2026-12-18', { waist: 85 }, coach.as, seen)).rejects.toMatchObject({ data: { code: 'DAY_TAKEN', count: 2 } })
    }
    expect(await save('2026-12-18', { waist: 85 }, coach.as, { id, sizes: { waist: 87, chest: 103.2 } })).toBe(id)
    const { page } = await list()
    expect(page).toHaveLength(1)
    expect(page[0]).toMatchObject({ id, addedBy: { name: 'Ola Nowak' } })
    expect(page[0]!.sizes).toEqual({ waist: 85 })
    // One that was deleted meanwhile is simply entered again.
    await client.as.mutation(api.sizes.remove, { id })
    await save('2026-12-18', { waist: 84 }, client.as, { id, sizes: { waist: 85 } })
    expect((await list()).page).toHaveLength(1)
  })

  it('are corrected as they were seen, stay by whoever added them, and never move onto another entry', async () => {
    const { coach, client, save, list } = await setup()
    const id = await save('2026-12-11', { chest: 103, arm: 36 })
    await save('2026-12-18', { chest: 104 })
    const update = (args: { date?: string; sizes?: Sizes }, seen: { date: string; sizes: Sizes }, as: Caller = coach.as) =>
      as.mutation(api.sizes.update, { id, ...args, seen })
    await update({ sizes: { arm: 36.4 } }, { date: '2026-12-11', sizes: { chest: 103, arm: 36 } })
    expect((await list()).page[1]).toMatchObject({ date: '2026-12-11', addedBy: null })
    expect((await list()).page[1]!.sizes).toEqual({ arm: 36.4 })
    for (const seen of [{ date: '2026-12-11', sizes: { chest: 103, arm: 36 } }, { date: '2026-12-10', sizes: { arm: 36.4 } }]) {
      await expect(update({ sizes: { arm: 37 } }, seen, client.as)).rejects.toThrow('SIZES_CHANGED')
    }
    await expect(update({ date: '2026-12-18' }, { date: '2026-12-11', sizes: { arm: 36.4 } })).rejects.toMatchObject({
      data: { code: 'DAY_TAKEN', count: 1 },
    })
    await update({ date: '2026-12-12' }, { date: '2026-12-11', sizes: { arm: 36.4 } })
    expect(await client.as.query(api.sizes.byId, { id })).toEqual({ date: '2026-12-12', sizes: { arm: 36.4 } })
    expect(await client.as.mutation(api.sizes.remove, { id })).toBe(true)
    expect(await client.as.query(api.sizes.byId, { id })).toBeNull()
    expect(await coach.as.mutation(api.sizes.remove, { id })).toBe(false)
    await expect(update({ sizes: { arm: 37 } }, { date: '2026-12-12', sizes: { arm: 36.4 } })).rejects.toThrow('SIZES_NOT_FOUND')
  })

  it('need at least one, each within the limits and with one decimal, on a real day that has come', async () => {
    const { client, save, list } = await setup()
    const sizes = { calf: MIN_SIZE, shoulders: MAX_SIZE }
    const id = await save('2026-12-01', sizes)
    const seen = { date: '2026-12-01', sizes }
    for (const arm of [MIN_SIZE - 0.1, MAX_SIZE + 0.1, 36.45, NaN]) {
      await expect(save('2026-12-02', { chest: 100, arm })).rejects.toThrow('INVALID_SIZE')
      await expect(client.as.mutation(api.sizes.update, { id, sizes: { arm }, seen })).rejects.toThrow('INVALID_SIZE')
    }
    await expect(save('2026-12-02', {})).rejects.toThrow('SIZES_EMPTY')
    await expect(client.as.mutation(api.sizes.update, { id, sizes: {}, seen })).rejects.toThrow('SIZES_EMPTY')
    const later = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10)
    for (const date of ['2026-02-30', '1999-12-31', later, '']) {
      await expect(save(date, sizes)).rejects.toThrow('INVALID_DATE')
      await expect(client.as.mutation(api.sizes.update, { id, date, seen })).rejects.toThrow('INVALID_DATE')
    }
    expect((await list()).page).toHaveLength(1)
  })

  it('over very many years are read within Convex’s limits, always from the real first ones', async () => {
    const { t, clientId, client, graph } = await setup(true)
    const all = MAX_SIZES_ON_GRAPH + 5
    const day = (index: number) => new Date(Date.UTC(2002, 0, 1 + index)).toISOString().slice(0, 10)
    const every = { chest: 1000, shoulders: 1200, arm: 360, waist: 870, hips: 1000, thigh: 580, calf: 380 }
    for (let from = 0; from < all; from += 1000) {
      await t.run(async (ctx) => {
        for (let index = from; index < Math.min(all, from + 1000); index++) {
          // The calf is measured for the first time on the third day.
          const { calf, ...others } = every
          const tenths = index < 2 ? { ...others, chest: 990 + index } : { ...others, calf }
          await ctx.db.insert('sizes', { clientId, authorId: client.userId, date: day(index), tenths })
        }
      })
    }
    const { points, isAll } = await graph()
    expect(isAll).toBe(false)
    expect(points).toHaveLength(MAX_SIZES_ON_GRAPH + 2)
    expect(points[0]).toMatchObject({ day: day(0), sizes: { chest: 99, waist: 87 } })
    expect(points[1]).toEqual({ day: day(2), sizes: { calf: 38 } })
    expect(points[2]!.day).toBe(day(5))
    expect(points.at(-1)!.day).toBe(day(all - 1))
  })
})

describe('who may see and change the measurements', () => {
  const seesNothing = async (all: Awaited<ReturnType<typeof setup>>, as: Caller, ids: Id<'sizes'>[]) => {
    const { t, clientId, save, list, graph } = all
    const stored = () => t.run((ctx) => ctx.db.query('sizes').collect())
    const before = await stored()
    expect((await list(as)).page).toEqual([])
    expect(await graph(as)).toEqual({ points: [], isAll: true })
    expect(await as.query(api.sizes.last, { clientId })).toBeNull()
    expect(await as.query(api.sizes.onDay, { clientId, date: '2026-12-05' })).toBeNull()
    // A taken day must not be told from a free one, nor a wrong size from a right one.
    for (const date of ['2026-12-05', '2026-12-08']) await expect(save(date, { arm: 1 }, as)).rejects.toThrow('NOT_YOUR_CLIENT')
    for (const id of ids) {
      expect(await as.query(api.sizes.byId, { id })).toBeNull()
      const seen = { date: '2026-12-05', sizes: { arm: 36 } }
      for (const change of [{ sizes: { arm: 37 } }, { sizes: {} }, { date: 'x' }, { date: '2026-12-06' }]) {
        await expect(as.mutation(api.sizes.update, { id, seen, ...change })).rejects.toThrow('SIZES_NOT_FOUND')
      }
    }
    expect(await stored()).toEqual(before)
  }
  const withEntries = async () => {
    const all = await setup()
    const ids = [await all.save('2026-12-05', { arm: 36 }), await all.save('2026-12-06', { arm: 36.2 }, all.coach.as)]
    const gone = await all.save('2026-12-07', { arm: 36.3 })
    await all.client.as.mutation(api.sizes.remove, { id: gone })
    return { ...all, ids, tried: [...ids, gone] }
  }

  it('is no other client or coach, nor anyone signed out', async () => {
    const all = await withEntries()
    for (const role of ['coach', 'client'] as const) {
      const { as } = await signInAs(all.t, { role })
      await seesNothing(all, as, all.tried)
      for (const id of all.tried) expect(await as.mutation(api.sizes.remove, { id })).toBe(false)
    }
    await seesNothing(all, all.t as unknown as Caller, all.tried)
    await expect(all.t.mutation(api.sizes.remove, { id: all.ids[0]! })).rejects.toThrow('NOT_SIGNED_IN')
    expect((await all.list()).page).toHaveLength(2)
  })

  it('is not a former coach, but the new one for all of it; the client keeps everything', async () => {
    const all = await withEntries()
    const next = await signInAs(all.t, { name: 'Jan Kos', role: 'coach' })
    await all.t.run(async (ctx) => {
      await ctx.db.patch('coachings', all.coachingId, { endedAt: 1 })
      await ctx.db.insert('coachings', { coachId: next.userId, clientId: all.clientId })
    })
    await seesNothing(all, all.coach.as, all.tried)
    for (const id of all.ids) expect(await all.coach.as.mutation(api.sizes.remove, { id })).toBe(false)
    expect((await all.list(next.as)).page).toMatchObject([{ addedBy: { isMe: false, name: 'Ola Nowak' } }, { addedBy: null }])
    await next.as.mutation(api.sizes.update, { id: all.ids[1]!, sizes: { arm: 36.4 }, seen: { date: '2026-12-06', sizes: { arm: 36.2 } } })
    expect((await all.list()).page[0]).toMatchObject({ sizes: { arm: 36.4 } })
  })
})
