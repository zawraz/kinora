import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { BodyPlace } from './model/bodyPlaces'
import { MAX_POINT_NOTE, MAX_POINTS } from './model/bodyPoints'
import { setupTest, signInAs } from './test.setup'

type Caller = Awaited<ReturnType<typeof signInAs>>['as']

const SHOULDER: BodyPlace = { side: 'front', x: 58, y: 94 }
const LOWER_BACK: BodyPlace = { side: 'back', x: 88, y: 176 }
const BESIDE: BodyPlace = { side: 'front', x: 30, y: 30 }
/** A point as someone saw it. */
const at = (note: string, place = SHOULDER) => ({ place, note })

async function setup() {
  const t = setupTest()
  const coach = await signInAs(t, { name: 'Jan Nowak', role: 'coach' })
  const client = await signInAs(t, { name: 'Marek Zieliński', role: 'client' })
  const clientId = client.userId
  const coachingId = await t.run((ctx) =>
    ctx.db.insert('coachings', { coachId: coach.userId, clientId, name: 'Mareczek Z.' }),
  )
  const add = (note: string, as: Caller = client.as, place = SHOULDER) =>
    as.mutation(api.bodyPoints.create, { clientId, place, note })
  const points = (as: Caller = coach.as) => as.query(api.bodyPoints.ofClient, { clientId })
  const notes = async (as?: Caller) => (await points(as))?.current.map(({ note }) => note)
  const earlier = async (as: Caller = coach.as, numItems = 10) =>
    (await as.query(api.bodyPoints.earlier, { clientId, paginationOpts: { numItems, cursor: null } })).page
  const count = (as: Caller = coach.as) => as.query(api.bodyPoints.currentCount, { clientId })
  /** Ends the coaching, and gives the client another coach. */
  const changeCoach = async () => {
    const next = await signInAs(t, { name: 'Ewa Lis', role: 'coach' })
    await t.run(async (ctx) => {
      await ctx.db.patch('coachings', coachingId, { endedAt: 1 })
      await ctx.db.insert('coachings', { coachId: next.userId, clientId })
    })
    return next
  }
  return { t, coach, client, clientId, coachingId, add, points, notes, earlier, count, changeCoach }
}

describe('points on the body map', () => {
  it('are seen by both, the newest first, with who added them as the viewer calls them', async () => {
    const { coach, client, add, points, count } = await setup()
    const first = await add('  Rwie przy wyciskaniu ')
    await add('Rozluźnione', coach.as, LOWER_BACK)
    const all = await points(coach.as)
    expect(all).toMatchObject({
      name: 'Mareczek Z.',
      firstName: 'Mareczek',
      hasCoach: true,
      hasEarlier: false,
      current: [
        { place: LOWER_BACK, note: 'Rozluźnione', isMine: true },
        { id: first, place: SHOULDER, note: 'Rwie przy wyciskaniu', isMine: false, author: 'Mareczek' },
      ],
    })
    expect(all!.current[0]!.at).toBeGreaterThan(Date.now() - 60_000)
    expect((await points(client.as))!.current).toMatchObject([{ isMine: false, author: 'Jan Nowak' }, { isMine: true }])
    expect(await count()).toBe(2)
    expect(await count(client.as)).toBe(2)
  })

  it('are changed by either of them, also those of the other, who stays the one who added them', async () => {
    const { coach, client, add, points } = await setup()
    const [mine, theirs] = [await add('A'), await add('B', coach.as)]
    await coach.as.mutation(api.bodyPoints.update, { id: mine, note: ' A2 ', seen: at('A') })
    await client.as.mutation(api.bodyPoints.update, { id: theirs, place: LOWER_BACK, seen: at('B') })
    // Only what is given changes.
    expect((await points(client.as))!.current).toMatchObject([
      { note: 'B', place: LOWER_BACK, isMine: false },
      { note: 'A2', place: SHOULDER, isMine: true },
    ])
  })

  it('are not changed over what the other one wrote or moved unseen, but follow in the rest', async () => {
    const { coach, client, add } = await setup()
    const id = await add('A')
    const change = (as: Caller, changes: { note?: string; place?: BodyPlace }, seen = at('A')) =>
      as.mutation(api.bodyPoints.update, { id, ...changes, seen })
    const stored = () => coach.as.query(api.bodyPoints.byId, { id })
    await change(client.as, { note: 'Dłuższa notatka' })
    await expect(change(coach.as, { note: 'B' })).rejects.toThrow('POINT_CHANGED')
    await expect(change(coach.as, { note: 'B', place: LOWER_BACK })).rejects.toThrow('POINT_CHANGED')
    expect(await stored()).toEqual(at('Dłuższa notatka'))
    // Only moved here, so the note stays the other one's.
    await change(coach.as, { place: LOWER_BACK })
    expect(await stored()).toEqual(at('Dłuższa notatka', LOWER_BACK))
    await expect(change(client.as, { place: { ...SHOULDER, x: 60 } })).rejects.toThrow('POINT_CHANGED')
    await change(client.as, { note: 'C' }, at('Dłuższa notatka'))
    expect(await stored()).toEqual(at('C', LOWER_BACK))
    // Once it is seen, it can be replaced, also when the point has been closed since.
    await coach.as.mutation(api.bodyPoints.close, { id })
    await expect(change(client.as, { note: 'D' })).rejects.toThrow('POINT_CHANGED')
    await change(client.as, { note: 'D', place: SHOULDER }, at('C', LOWER_BACK))
    expect(await stored()).toEqual(at('D'))
    await coach.as.mutation(api.bodyPoints.remove, { id })
    expect(await stored()).toBeNull()
  })

  it('leave the map once closed, the last closed first, and stay among the earlier ones', async () => {
    const { coach, client, add, notes, points, earlier, count } = await setup()
    const [a, b] = [await add('A'), await add('B', coach.as)]
    await add('C')
    await coach.as.mutation(api.bodyPoints.close, { id: a })
    await new Promise((resolve) => setTimeout(resolve, 5))
    await client.as.mutation(api.bodyPoints.close, { id: b })
    const closed = await earlier()
    // Once more changes nothing.
    await new Promise((resolve) => setTimeout(resolve, 5))
    await client.as.mutation(api.bodyPoints.close, { id: a })
    expect(await earlier()).toEqual(closed)
    expect(closed).toMatchObject([
      { id: b, note: 'B', isMine: true },
      { id: a, note: 'A', isMine: false, author: 'Mareczek', place: SHOULDER },
    ])
    expect(closed[0]!.closedAt).toBeGreaterThanOrEqual(closed[0]!.at)
    expect(await notes()).toEqual(['C'])
    expect(await points()).toMatchObject({ hasEarlier: true })
    expect(await count()).toBe(1)
    const page = { clientId: client.userId, paginationOpts: { numItems: 1, cursor: null } }
    expect(await client.as.query(api.bodyPoints.earlier, page)).toMatchObject({ page: [{ id: b }], isDone: false })
    // What was typed in a form open meanwhile is not lost.
    await client.as.mutation(api.bodyPoints.update, { id: a, note: 'A2', seen: at('A') })
    expect(await earlier()).toMatchObject([{ note: 'B' }, { note: 'A2' }])
  })

  it('can be deleted for good', async () => {
    const { coach, client, add, notes } = await setup()
    const id = await add('A')
    await coach.as.mutation(api.bodyPoints.remove, { id })
    expect(await notes()).toEqual([])
    // Once more, such as from another device, is as good as done.
    await client.as.mutation(api.bodyPoints.remove, { id })
    await expect(client.as.mutation(api.bodyPoints.update, { id, note: 'B', seen: at('A') })).rejects.toThrow('POINT_NOT_FOUND')
    await expect(client.as.mutation(api.bodyPoints.close, { id })).rejects.toThrow('POINT_NOT_FOUND')
  })

  it('can be deleted by either of them also once they are no longer current, whoever added them', async () => {
    const { coach, client, add, notes, points, earlier } = await setup()
    const [a, b] = [await add('A'), await add('B', coach.as)]
    await add('C')
    for (const id of [a, b]) await client.as.mutation(api.bodyPoints.close, { id })
    await coach.as.mutation(api.bodyPoints.remove, { id: a })
    expect(await earlier()).toMatchObject([{ id: b }])
    await client.as.mutation(api.bodyPoints.remove, { id: b })
    expect(await earlier(client.as)).toEqual([])
    expect(await points()).toMatchObject({ hasEarlier: false })
    expect(await notes()).toEqual(['C'])
  })

  it('need a note that isn’t too long, and a place on the body', async () => {
    const { client, add, notes, points } = await setup()
    await expect(add('  ')).rejects.toThrow('POINT_EMPTY')
    await expect(add('x'.repeat(MAX_POINT_NOTE + 1))).rejects.toThrow('TOO_LONG')
    for (const place of [BESIDE, { ...SHOULDER, x: NaN }, { ...SHOULDER, y: 5000 }]) {
      await expect(add('A', client.as, place)).rejects.toThrow('INVALID_PLACE')
    }
    const id = await add('x'.repeat(MAX_POINT_NOTE), client.as, { side: 'front', x: 58.04321, y: 93.96 })
    expect((await points())!.current[0]!.place).toEqual({ side: 'front', x: 58, y: 94 })
    const seen = at('x'.repeat(MAX_POINT_NOTE))
    await expect(client.as.mutation(api.bodyPoints.update, { id, note: ' ', seen })).rejects.toThrow('POINT_EMPTY')
    await expect(client.as.mutation(api.bodyPoints.update, { id, place: BESIDE, seen })).rejects.toThrow('INVALID_PLACE')
    expect(await notes()).toHaveLength(1)
  })

  it('are only so many at once; earlier ones don’t count', async () => {
    const { client, add, count } = await setup()
    const first = await add('0')
    for (let index = 1; index < MAX_POINTS; index++) await add(String(index))
    await expect(add('Za dużo')).rejects.toThrow('TOO_MANY_POINTS')
    await client.as.mutation(api.bodyPoints.close, { id: first })
    await add('Ostatni')
    expect(await count()).toBe(MAX_POINTS)
  })
})

describe('who may see and change points', () => {
  /** Everything, tried by someone for whom there is nothing there. */
  const seesNothing = async ({ clientId, add, points, earlier, count, t }: Awaited<ReturnType<typeof setup>>, as: Caller) => {
    const ids = await t.run(async (ctx) => (await ctx.db.query('bodyPoints').take(10)).map(({ _id }) => _id))
    const before = await t.run((ctx) => ctx.db.query('bodyPoints').take(10))
    expect(ids).toHaveLength(2)
    expect(await points(as)).toBeNull()
    expect(await earlier(as)).toEqual([])
    expect(await count(as)).toBe(0)
    await expect(add('X', as)).rejects.toThrow('NOT_YOUR_CLIENT')
    for (const id of ids) {
      await expect(as.mutation(api.bodyPoints.update, { id, note: 'X', seen: at('Teraz') })).rejects.toThrow('POINT_NOT_FOUND')
      // Not even what is wrong with it.
      await expect(as.mutation(api.bodyPoints.update, { id, note: '', place: BESIDE, seen: at('Teraz') })).rejects.toThrow('POINT_NOT_FOUND')
      expect(await as.query(api.bodyPoints.byId, { id })).toBeNull()
      await expect(as.mutation(api.bodyPoints.close, { id })).rejects.toThrow('POINT_NOT_FOUND')
      expect(await as.mutation(api.bodyPoints.remove, { id })).toBeNull()
    }
    expect(await t.run((ctx) => ctx.db.query('bodyPoints').take(10))).toEqual(before)
    expect(clientId).toBeTruthy()
  }
  const withPoints = async () => {
    const all = await setup()
    await all.client.as.mutation(api.bodyPoints.close, { id: await all.add('Kiedyś', all.coach.as) })
    await all.add('Teraz')
    return all
  }

  it('is no stranger, other client or other coach, nor anyone signed out', async () => {
    const all = await withPoints()
    for (const role of ['coach', 'client'] as const) await seesNothing(all, (await signInAs(all.t, { role })).as)
    const id = (await all.points())!.current[0]!.id
    expect(await all.t.query(api.bodyPoints.ofClient, { clientId: all.clientId })).toBeNull()
    await expect(all.t.mutation(api.bodyPoints.update, { id, note: 'X', seen: at('Teraz') })).rejects.toThrow('POINT_NOT_FOUND')
    await expect(all.t.mutation(api.bodyPoints.remove, { id })).rejects.toThrow('NOT_SIGNED_IN')
    expect(await all.coach.as.query(api.bodyPoints.ofClient, { clientId: 'nobody' })).toBeNull()
  })

  it('is the current coach, for all the points, and no longer the former one', async () => {
    const all = await withPoints()
    const next = await all.changeCoach()
    await seesNothing(all, all.coach.as)
    expect(await all.points(next.as)).toMatchObject({ name: 'Marek Zieliński', current: [{ note: 'Teraz', author: 'Marek' }] })
    expect(await all.earlier(next.as)).toMatchObject([{ note: 'Kiedyś', isMine: false, author: 'Jan Nowak' }])
    const id = (await all.points(next.as))!.current[0]!.id
    await next.as.mutation(api.bodyPoints.update, { id, note: 'Zmienione', seen: at('Teraz') })
    expect(await all.notes(all.client.as)).toEqual(['Zmienione'])
  })

  it('is the client also without a coach', async () => {
    const all = await withPoints()
    await all.t.run((ctx) => ctx.db.patch('coachings', all.coachingId, { endedAt: 1 }))
    await seesNothing(all, all.coach.as)
    expect(await all.points(all.client.as)).toMatchObject({ hasCoach: false, current: [{ note: 'Teraz' }] })
    expect(await all.earlier(all.client.as)).toHaveLength(1)
    await all.add('Nowy')
    expect(await all.notes(all.client.as)).toEqual(['Nowy', 'Teraz'])
  })
})
