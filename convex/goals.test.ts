import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import { MAX_GOAL, MAX_GOALS } from './model/goals'
import { setupTest, signInAs } from './test.setup'

type Caller = Awaited<ReturnType<typeof signInAs>>['as']

async function setup() {
  const t = setupTest()
  const coach = await signInAs(t, { name: 'Ola', role: 'coach' })
  const client = await signInAs(t, { name: 'Marek Lis', role: 'client' })
  const clientId = client.userId
  const coachingId = await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId, name: 'Marek' }))
  const add = (text: string, date = '2027-01-05', as: Caller = coach.as) =>
    as.mutation(api.goals.create, { clientId, text, date })
  const goals = (as: Caller = coach.as) => as.query(api.goals.ofClient, { clientId })
  const current = async (as?: Caller) => (await goals(as))?.current.map(({ text }) => text)
  const reached = async (as: Caller = coach.as, numItems = 10) =>
    (await as.query(api.goals.reached, { clientId, paginationOpts: { numItems, cursor: null } })).page
  /** Ends the coaching, and gives the client another coach. */
  const changeCoach = async () => {
    const next = await signInAs(t, { name: 'Jan', role: 'coach' })
    await t.run(async (ctx) => {
      await ctx.db.patch('coachings', coachingId, { endedAt: 1 })
      await ctx.db.insert('coachings', { coachId: next.userId, clientId })
    })
    return next
  }
  return { t, coach, client, clientId, add, goals, current, reached, changeCoach }
}

describe('a client’s goals', () => {
  it('are kept by the coach and read by both, the newest first', async () => {
    const { coach, client, clientId, add, goals } = await setup()
    const first = await add('  Przysiad 100 kg ', '2026-12-01')
    await add('Bieg', '2027-01-05')
    await coach.as.mutation(api.goals.update, { id: first, text: ' Przysiad 110 kg' })
    const current = [
      { text: 'Bieg', addedOn: '2027-01-05' },
      { id: first, text: 'Przysiad 110 kg', addedOn: '2026-12-01' },
    ]
    // The coach sees the name they gave the client.
    expect(await goals()).toMatchObject({ id: clientId, name: 'Marek', current, hasReached: false })
    expect(await goals(client.as)).toMatchObject({ name: 'Marek Lis', current, hasReached: false })
  })

  it('leave the current ones once reached, the last reached first, and can come back', async () => {
    const { coach, client, clientId, add, goals, current, reached } = await setup()
    const [a, b, c] = [await add('A', '2026-12-01'), await add('B'), await add('C')]
    await coach.as.mutation(api.goals.reach, { id: b, date: '2027-01-10' })
    // They are sorted by the moment.
    await new Promise((resolve) => setTimeout(resolve, 5))
    await coach.as.mutation(api.goals.reach, { id: a, date: '2027-01-10' })
    // Once more changes nothing, not even the day.
    await coach.as.mutation(api.goals.reach, { id: b, date: '2027-01-12' })
    expect(await current()).toEqual(['C'])
    for (const { as } of [coach, client]) {
      expect(await reached(as)).toEqual([
        { id: a, text: 'A', reachedOn: '2027-01-10' },
        { id: b, text: 'B', reachedOn: '2027-01-10' },
      ])
      expect(await goals(as)).toMatchObject({ hasReached: true })
    }
    const page = await coach.as.query(api.goals.reached, { clientId, paginationOpts: { numItems: 1, cursor: null } })
    expect(page).toMatchObject({ page: [{ id: a }], isDone: false })

    await coach.as.mutation(api.goals.unreach, { id: a })
    await coach.as.mutation(api.goals.unreach, { id: c })
    expect(await goals()).toMatchObject({ current: [{ text: 'C' }, { text: 'A', addedOn: '2026-12-01' }] })
    expect(await reached()).toMatchObject([{ id: b }])
  })

  it('can be deleted for good', async () => {
    const { coach, add, current } = await setup()
    const id = await add('A')
    await coach.as.mutation(api.goals.remove, { id })
    expect(await current()).toEqual([])
    // Once more, such as from another device, is as good as done.
    await coach.as.mutation(api.goals.remove, { id })
    await expect(coach.as.mutation(api.goals.update, { id, text: 'B' })).rejects.toThrow('GOAL_NOT_FOUND')
    await expect(coach.as.mutation(api.goals.reach, { id, date: '2027-01-10' })).rejects.toThrow('GOAL_NOT_FOUND')
  })

  it('need a text that isn’t too long, and a real day', async () => {
    const { coach, add, current } = await setup()
    await expect(add('  ')).rejects.toThrow('GOAL_EMPTY')
    await expect(add('x'.repeat(MAX_GOAL + 1))).rejects.toThrow('TOO_LONG')
    await expect(add('A', '2027-02-30')).rejects.toThrow('INVALID_DATE')
    const id = await add('x'.repeat(MAX_GOAL))
    await expect(coach.as.mutation(api.goals.update, { id, text: ' ' })).rejects.toThrow('GOAL_EMPTY')
    await expect(coach.as.mutation(api.goals.reach, { id, date: 'dziś' })).rejects.toThrow('INVALID_DATE')
    expect(await current()).toHaveLength(1)
  })

  it('are only so many at once; reached ones don’t count', async () => {
    const { coach, add, current } = await setup()
    const first = await add('0')
    for (let index = 1; index < MAX_GOALS; index++) await add(String(index))
    await expect(add('Za dużo')).rejects.toThrow('TOO_MANY_GOALS')
    await coach.as.mutation(api.goals.reach, { id: first, date: '2027-01-10' })
    await add('Ostatni')
    await expect(coach.as.mutation(api.goals.unreach, { id: first })).rejects.toThrow('TOO_MANY_GOALS')
    expect(await current()).toHaveLength(MAX_GOALS)
  })
})

describe('who may change and see goals', () => {
  /** Every change, tried by someone who may not. */
  const refuses = async (
    { clientId, add, coach, current, reached }: Awaited<ReturnType<typeof setup>>,
    as: Caller,
    errors: { add: string; change: string; remove: string | null },
    check = coach.as,
  ) => {
    const [id] = (await check.query(api.goals.ofClient, { clientId }))!.current.map(({ id }) => id)
    const [done] = (await reached(check)).map(({ id }) => id)
    await expect(add('X', undefined, as)).rejects.toThrow(errors.add)
    await expect(as.mutation(api.goals.update, { id: id!, text: 'X' })).rejects.toThrow(errors.change)
    await expect(as.mutation(api.goals.reach, { id: id!, date: '2027-01-10' })).rejects.toThrow(errors.change)
    await expect(as.mutation(api.goals.unreach, { id: done! })).rejects.toThrow(errors.change)
    const removing = as.mutation(api.goals.remove, { id: id! })
    if (errors.remove) await expect(removing).rejects.toThrow(errors.remove)
    else expect(await removing).toBeNull()
    expect(await current(check)).toEqual(['Teraz'])
    expect(await reached(check)).toMatchObject([{ text: 'Osiągnięty' }])
  }
  /** As if the goal weren't there. */
  const NOT_THERE = { add: 'NOT_YOUR_CLIENT', change: 'GOAL_NOT_FOUND', remove: null }
  const withGoals = async () => {
    const all = await setup()
    const done = await all.add('Osiągnięty')
    await all.coach.as.mutation(api.goals.reach, { id: done, date: '2027-01-08' })
    await all.add('Teraz')
    return all
  }

  it('is not the client for changing: they only read', async () => {
    const all = await withGoals()
    await refuses(all, all.client.as, { add: 'NOT_ALLOWED', change: 'NOT_ALLOWED', remove: 'NOT_ALLOWED' })
    expect(await all.current(all.client.as)).toEqual(['Teraz'])
    expect(await all.reached(all.client.as)).toHaveLength(1)
  })

  it('is no stranger, other client or other coach, nor anyone signed out', async () => {
    const all = await withGoals()
    const { t, clientId, goals, reached } = all
    const others = [await signInAs(t, { role: 'coach' }), await signInAs(t, { role: 'client' })]
    for (const { as } of others) {
      await refuses(all, as, NOT_THERE)
      expect(await goals(as)).toBeNull()
      expect(await reached(as)).toEqual([])
    }
    expect(await t.query(api.goals.ofClient, { clientId })).toBeNull()
    const { id } = (await goals())!.current[0]!
    await expect(t.mutation(api.goals.update, { id, text: 'X' })).rejects.toThrow('GOAL_NOT_FOUND')
    await expect(t.mutation(api.goals.remove, { id })).rejects.toThrow('NOT_SIGNED_IN')
    expect(await all.current()).toEqual(['Teraz'])
    expect(await all.coach.as.query(api.goals.ofClient, { clientId: 'nobody' })).toBeNull()
  })

  it('is the current coach, for all the goals, and no longer the former one', async () => {
    const all = await withGoals()
    const { coach, goals, reached, add, current } = all
    const next = await all.changeCoach()
    await refuses(all, coach.as, NOT_THERE, next.as)
    expect(await goals(coach.as)).toBeNull()
    expect(await reached(coach.as)).toEqual([])

    const [goal] = (await goals(next.as))!.current
    await next.as.mutation(api.goals.update, { id: goal!.id, text: 'Zmieniony' })
    await next.as.mutation(api.goals.unreach, { id: (await reached(next.as))[0]!.id })
    await add('Nowy', undefined, next.as)
    expect(await current(next.as)).toEqual(['Nowy', 'Zmieniony', 'Osiągnięty'])
    await next.as.mutation(api.goals.remove, { id: goal!.id })
    expect(await current(next.as)).toEqual(['Nowy', 'Osiągnięty'])
  })
})
