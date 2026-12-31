import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './_generated/api'
import { CLEARED_AT_ONCE, MAX_ITEM, MAX_OPEN_ITEMS, MAX_SHOWN_TICKED } from './model/notebook'
import { setupTest, signInAs } from './test.setup'

type Caller = Awaited<ReturnType<typeof signInAs>>['as']

async function setup() {
  const t = setupTest()
  const coach = await signInAs(t, { name: 'Ola', role: 'coach' })
  const add = (text: string, as: Caller = coach.as) => as.mutation(api.notebook.create, { text })
  const tick = (id: Awaited<ReturnType<typeof add>>, isTicked = true, as: Caller = coach.as) =>
    as.mutation(api.notebook.setTicked, { id, isTicked })
  const mine = (as: Caller = coach.as) => as.query(api.notebook.mine, {})
  const texts = async (as?: Caller) => (await mine(as))?.items.map(({ text, isTicked }) => (isTicked ? `[x] ${text}` : text))
  /** Ticked notes straight into the database, the first ticked first. */
  const seedTicked = (count: number) =>
    t.run(async (ctx) => {
      for (let i = 0; i < count; i++) await ctx.db.insert('notebookItems', { coachId: coach.userId, text: `T${i}`, tickedAt: i + 1 })
    })
  const stored = () => t.run(async (ctx) => (await ctx.db.query('notebookItems').collect()).length)
  return { t, coach, add, tick, mine, texts, seedTicked, stored }
}

/** Ticked notes are sorted by the moment. */
const later = () => new Promise((resolve) => setTimeout(resolve, 5))

afterEach(() => vi.useRealTimers())

describe('a coach’s notebook', () => {
  it('has the open items as written, the oldest first, and the ticked ones below, the last ticked last', async () => {
    const { add, tick, mine, texts } = await setup()
    const [a, b, c] = [await add('  Zamówić gumy '), await add('B'), await add('C')]
    expect(await mine()).toMatchObject({
      items: [{ id: a, text: 'Zamówić gumy', isTicked: false }, { id: b }, { id: c }],
      hasMoreTicked: false,
    })
    await tick(b)
    await later()
    await tick(a)
    // Once more changes nothing.
    await tick(b)
    expect(await texts()).toEqual(['C', '[x] B', '[x] Zamówić gumy'])
    await tick(a, false)
    await tick(a, false)
    expect(await texts()).toEqual(['Zamówić gumy', 'C', '[x] B'])
  })

  it('puts the soonest deadline first, then the notes without one, and ticked ones still last', async () => {
    const { coach, add, tick, mine, texts } = await setup()
    const at = Date.now() + 100_000
    const due = (text: string, time: number) => coach.as.mutation(api.notebook.create, { text, deadline: { at: time, hasHour: false } })
    await add('none 1')
    await due('later', at + 2)
    const first = await due('first', at)
    await add('none 2')
    await due('same', at + 2)
    expect(await texts()).toEqual(['first', 'later', 'same', 'none 1', 'none 2'])
    expect((await mine())!.items[0]!.deadline).toEqual({ at, hasHour: false })
    expect((await mine())!.items[3]!.deadline).toBeNull()
    await tick(first)
    expect(await texts()).toEqual(['later', 'same', 'none 1', 'none 2', '[x] first'])
  })

  it('changes and takes away a deadline, and leaves it to a change that says nothing of it', async () => {
    const { coach, add, mine } = await setup()
    const id = await add('A')
    const change = async (deadline?: { at: number; hasHour: boolean } | null) => {
      await coach.as.mutation(api.notebook.update, { id, text: 'A', ...(deadline !== undefined && { deadline }) })
      return (await mine())!.items[0]!.deadline
    }
    const deadline = { at: Date.now() + 100_000, hasHour: true }
    expect(await change(deadline)).toEqual(deadline)
    expect(await change()).toEqual(deadline)
    expect(await change(null)).toBeNull()
    for (const at of [NaN, 0.5, -1, Date.now() + 2000 * 24 * 60 * 60 * 1000]) await expect(change({ at, hasHour: true })).rejects.toThrow('NOT_A_DEADLINE')
  })

  it('has the notes written before there were deadlines, without one', async () => {
    const { t, coach, mine } = await setup()
    await t.run((ctx) => ctx.db.insert('notebookItems', { coachId: coach.userId, text: 'old' }))
    expect((await mine())!.items).toMatchObject([{ text: 'old', isTicked: false, deadline: null }])
  })

  it('can change and delete a note', async () => {
    const { coach, add, tick, texts } = await setup()
    const id = await add('A')
    await coach.as.mutation(api.notebook.update, { id, text: ' B ' })
    expect(await texts()).toEqual(['B'])
    await coach.as.mutation(api.notebook.remove, { id })
    expect(await texts()).toEqual([])
    // Once more, such as from another device, is as good as done.
    await coach.as.mutation(api.notebook.remove, { id })
    await expect(coach.as.mutation(api.notebook.update, { id, text: 'C' })).rejects.toThrow('ITEM_NOT_FOUND')
    await expect(tick(id)).rejects.toThrow('ITEM_NOT_FOUND')
  })

  it('needs a text that isn’t too long', async () => {
    const { coach, add, texts } = await setup()
    await expect(add('  ')).rejects.toThrow('ITEM_EMPTY')
    await expect(add('x'.repeat(MAX_ITEM + 1))).rejects.toThrow('TOO_LONG')
    const id = await add('x'.repeat(MAX_ITEM))
    await expect(coach.as.mutation(api.notebook.update, { id, text: ' ' })).rejects.toThrow('ITEM_EMPTY')
    await expect(coach.as.mutation(api.notebook.update, { id, text: 'x'.repeat(MAX_ITEM + 1) })).rejects.toThrow('TOO_LONG')
    expect(await texts()).toEqual(['x'.repeat(MAX_ITEM)])
  })

  it('has room for only so many open items, also when one is unticked', async () => {
    const { add, tick, texts } = await setup()
    const first = await add('first')
    await tick(first)
    for (let i = 0; i < MAX_OPEN_ITEMS; i++) await add(`n${i}`)
    await expect(add('one more')).rejects.toThrow('TOO_MANY_ITEMS')
    await expect(tick(first, false)).rejects.toThrow('TOO_MANY_ITEMS')
    expect(await texts()).toHaveLength(MAX_OPEN_ITEMS + 1)
  })

  it('shows only the last ticked, and says there are more', async () => {
    const { mine, seedTicked } = await setup()
    await seedTicked(MAX_SHOWN_TICKED)
    expect(await mine()).toMatchObject({ hasMoreTicked: false })
    await seedTicked(1)
    const { items, hasMoreTicked } = (await mine())!
    expect(hasMoreTicked).toBe(true)
    expect(items).toHaveLength(MAX_SHOWN_TICKED)
    expect(items.at(-1)!.text).toBe(`T${MAX_SHOWN_TICKED - 1}`)
  })

  it('clears every ticked item, however many, and leaves the open ones and other coaches’', async () => {
    vi.useFakeTimers()
    const { t, coach, add, tick, texts, seedTicked, stored } = await setup()
    await add('open')
    const other = await signInAs(t, { name: 'Jan', role: 'coach' })
    await tick(await add('theirs', other.as), true, other.as)
    await seedTicked(CLEARED_AT_ONCE * 2 + 5)
    await coach.as.mutation(api.notebook.clearTicked, { upTo: (await coach.as.query(api.notebook.mine, {}))!.newestTickedAt! })
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await texts()).toEqual(['open'])
    expect(await stored()).toBe(2)
    expect(await texts(other.as)).toEqual(['[x] theirs'])
  })

  it('clears only what was ticked by then: what is ticked later, or unticked meanwhile, stays', async () => {
    const { coach, add, tick, mine, texts } = await setup()
    expect(await mine()).toMatchObject({ newestTickedAt: null })
    const [a, b, c] = [await add('A'), await add('B'), await add('C')]
    await tick(a)
    await later()
    await tick(b)
    const upTo = (await mine())!.newestTickedAt!
    await later()
    await tick(c)
    await tick(a, false)
    await coach.as.mutation(api.notebook.clearTicked, { upTo })
    expect(await texts()).toEqual(['A', '[x] C'])
  })

  it('clears all ticked at the same moment, also across transactions', async () => {
    vi.useFakeTimers()
    const { t, coach, stored } = await setup()
    await t.run(async (ctx) => {
      for (let i = 0; i < CLEARED_AT_ONCE + 5; i++) {
        await ctx.db.insert('notebookItems', { coachId: coach.userId, text: `S${i}`, tickedAt: 7 })
      }
    })
    await coach.as.mutation(api.notebook.clearTicked, { upTo: 7 })
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(await stored()).toBe(0)
  })

  it('never clears past the server’s now', async () => {
    const { t, coach, stored } = await setup()
    await t.run((ctx) => ctx.db.insert('notebookItems', { coachId: coach.userId, text: 'ahead', tickedAt: Date.now() + 60_000 }))
    await coach.as.mutation(api.notebook.clearTicked, { upTo: Number.MAX_SAFE_INTEGER })
    expect(await stored()).toBe(1)
  })

  it('is only for the coach who wrote it', async () => {
    const { t, coach, add, mine, texts, seedTicked, stored } = await setup()
    const id = await add('secret')
    await seedTicked(1)
    const client = await signInAs(t, { name: 'Marek', role: 'client' })
    await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId: client.userId }))
    const other = await signInAs(t, { name: 'Jan', role: 'coach' })
    expect(await mine(client.as)).toBeNull()
    expect(await t.query(api.notebook.mine, {})).toBeNull()
    expect(await texts(other.as)).toEqual([])

    for (const as of [client.as, t] as Caller[]) {
      await expect(add('A', as)).rejects.toThrow()
      await expect(as.mutation(api.notebook.update, { id, text: 'A' })).rejects.toThrow()
      await expect(as.mutation(api.notebook.setTicked, { id, isTicked: true })).rejects.toThrow()
      await expect(as.mutation(api.notebook.remove, { id })).rejects.toThrow()
      await expect(as.mutation(api.notebook.clearTicked, { upTo: 1 })).rejects.toThrow()
    }
    // To another coach, it is as if there were no such note.
    await expect(other.as.mutation(api.notebook.update, { id, text: 'A' })).rejects.toThrow('ITEM_NOT_FOUND')
    await expect(other.as.mutation(api.notebook.setTicked, { id, isTicked: true })).rejects.toThrow('ITEM_NOT_FOUND')
    // Deleting one answers the same whether it is there or not.
    expect(await other.as.mutation(api.notebook.remove, { id })).toBeNull()
    await other.as.mutation(api.notebook.clearTicked, { upTo: Date.now() })
    expect(await texts()).toEqual(['secret', '[x] T0'])
    expect(await stored()).toBe(2)
  })
})
