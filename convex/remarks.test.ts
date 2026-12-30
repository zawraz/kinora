import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Doc, Id } from './_generated/dataModel'
import { MAX_CARD_REMARKS, MAX_CARD_TEXT, MAX_COMMENTS_SHOWN, MAX_REMARKS_COUNTED } from './model/comments'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

const page = (numItems: number, cursor: string | null = null) => ({ numItems, cursor })

async function setup() {
  const t = setupTest()
  const coach = savingAtOnce(t, await signInAs(t, { name: 'Ola', role: 'coach' }))
  const client = await signInAs(t, { name: 'Marek Lis', role: 'client' })
  const clientId = client.userId
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const trainingId = await coach.as.mutation(api.trainings.create, { plan: { clientId }, name: 'A' })
  const exerciseId = await coach.as.mutation(api.exercises.create, {
    trainingId,
    fields: { name: 'RDL', sets: 3, measure: 'reps', target: '', note: '', bodyParts: [] },
  })
  const write = (text: string, about: { trainingId?: Id<'trainings'>; exerciseId?: Id<'exercises'> } = {}) =>
    client.as.mutation(api.comments.create, { text, ...about })
  const read = async (who: Pick<typeof t, 'query'> = client.as) =>
    (await who.query(api.comments.current, { clientId, paginationOpts: page(10) })).page
  const current = async (who: Pick<typeof t, 'query'> = client.as) => (await read(who)).map(({ text }) => text)
  const settled = async (who: Pick<typeof t, 'query'> = client.as) =>
    (await who.query(api.comments.settled, { clientId, paginationOpts: page(10) })).page.map(({ text }) => text)
  /** A comment as it was stored before remarks could be settled. */
  const old = (text: string, fields: Partial<Doc<'comments'>> = {}) =>
    t.run((ctx) => ctx.db.insert('comments', { trainingId, authorId: clientId, text, ...fields }))
  return { t, coach, client, clientId, trainingId, exerciseId, write, read, current, settled, old }
}

describe('a client’s remarks', () => {
  it('are together, the newest first, and say what they are about', async () => {
    const { coach, clientId, trainingId, exerciseId, write, read } = await setup()
    const first = await write('Kolano', { trainingId, exerciseId })
    await write('Lekko', { trainingId })
    await write('Wyjazd')
    await coach.as.mutation(api.comments.reply, { to: first, text: 'Mniej kg' })

    expect(await read()).toMatchObject([
      { text: 'Wyjazd', training: null, exercise: null, isNew: true, isMine: true, canWrite: true, replies: [] },
      { text: 'Lekko', training: 'A', exercise: null, isNew: true },
      { text: 'Kolano', training: 'A', exercise: 'RDL', isNew: false, replies: [{ text: 'Mniej kg', authorName: 'Ola', isMine: false }] },
    ])
    expect(await read(coach.as)).toMatchObject([{ isMine: false, authorName: 'Marek Lis' }, {}, { replies: [{ isMine: true }] }])
    expect(await coach.as.query(api.comments.remarksOf, { clientId })).toEqual({
      name: 'Marek Lis', firstName: 'Marek', current: 3, settled: 0,
    })
  })

  it('are current until the coach or the client settles them, whatever is answered or read', async () => {
    const { coach, client, clientId, write, current, settled } = await setup()
    const [a, b, c] = [await write('A'), await write('B'), await write('C')]
    await coach.as.mutation(api.comments.reply, { to: a, text: 'D' })
    await coach.as.mutation(api.comments.markRead, { id: b })
    expect(await current()).toEqual(['C', 'B', 'A'])
    expect(await settled()).toEqual([])
    expect(await coach.as.query(api.comments.currentCount, { clientId })).toEqual({ new: 1, current: 3 })

    await client.as.mutation(api.comments.settle, { id: a })
    // Settling a new one ends that too.
    await coach.as.mutation(api.comments.settle, { id: c })
    await coach.as.mutation(api.comments.settle, { id: c })
    expect(await current()).toEqual(['B'])
    // The last settled is the first.
    expect(await settled(coach.as)).toEqual(['C', 'A'])
    expect(await client.as.query(api.comments.currentCount, { clientId })).toEqual({ new: 0, current: 1 })
    expect(await client.as.query(api.comments.remarksOf, { clientId })).toMatchObject({ current: 1, settled: 2 })

    // An answer doesn't bring a settled one back.
    await coach.as.mutation(api.comments.reply, { to: c, text: 'E' })
    await coach.as.mutation(api.comments.markRead, { id: c })
    expect(await current()).toEqual(['B'])
  })

  it('from before are all current, new, answered or read, and stay so until settled', async () => {
    const { t, coach, clientId, current, settled, old } = await setup()
    const answered = await old('Dawna')
    await old('Odpowiedź', { authorId: coach.userId, replyTo: answered })
    await old('Przeczytana')
    const waiting = await old('Nowa', { newFrom: clientId })
    expect(await current()).toEqual(['Nowa', 'Przeczytana', 'Dawna'])
    await coach.as.mutation(api.comments.markRead, { id: waiting })
    await coach.as.mutation(api.comments.reply, { to: answered, text: 'Druga' })
    expect(await current()).toEqual(['Nowa', 'Przeczytana', 'Dawna'])
    expect(await settled()).toEqual([])
    expect(await t.run((ctx) => ctx.db.get('comments', answered))).not.toHaveProperty('settledAt')
    await coach.as.mutation(api.comments.settle, { id: answered })
    expect(await current()).toEqual(['Nowa', 'Przeczytana'])
    expect(await settled()).toEqual(['Dawna'])
  })

  it('are current again after the coach or the client takes the settling back, in their place and with the replies', async () => {
    const { coach, client, clientId, write, read, current, settled } = await setup()
    const [a, b] = [await write('A'), await write('B'), await write('C')]
    await coach.as.mutation(api.comments.reply, { to: a, text: 'D' })
    await coach.as.mutation(api.comments.settle, { id: a })
    await client.as.mutation(api.comments.settle, { id: b })
    expect(await current()).toEqual(['C'])

    // Whoever settled it.
    await client.as.mutation(api.comments.makeCurrent, { id: a })
    await coach.as.mutation(api.comments.makeCurrent, { id: b })
    expect(await settled()).toEqual([])
    expect(await read()).toMatchObject([{ text: 'C' }, { text: 'B' }, { text: 'A', replies: [{ text: 'D' }] }])
    expect(await client.as.query(api.comments.remarksOf, { clientId })).toMatchObject({ current: 3, settled: 0 })
  })

  it('are new again when made current only if they were when settled, and the coach hasn’t answered since', async () => {
    const { t, coach, client, clientId, write, read, old } = await setup()
    const [waiting, known, answered] = [await write('Nowa'), await write('Przeczytana'), await write('Odpisana')]
    const before = await old('Dawna', { settledAt: 1 })
    await coach.as.mutation(api.comments.markRead, { id: known })
    for (const id of [waiting, known, answered]) await client.as.mutation(api.comments.settle, { id })
    // Settling it twice doesn't lose that it was new.
    await client.as.mutation(api.comments.settle, { id: waiting })
    await coach.as.mutation(api.comments.reply, { to: answered, text: 'Tak' })
    expect(await coach.as.query(api.comments.currentCount, { clientId })).toEqual({ new: 0, current: 0 })

    for (const id of [waiting, known, answered, before]) await client.as.mutation(api.comments.makeCurrent, { id })
    // Nor does making it current twice.
    await client.as.mutation(api.comments.makeCurrent, { id: waiting })
    expect((await read(coach.as)).filter(({ isNew }) => isNew).map(({ text }) => text)).toEqual(['Nowa'])
    expect(await coach.as.query(api.comments.currentCount, { clientId })).toEqual({ new: 1, current: 4 })

    // Once read, settling it again and taking that back doesn't make it new.
    await coach.as.mutation(api.comments.markRead, { id: waiting })
    await coach.as.mutation(api.comments.settle, { id: waiting })
    await coach.as.mutation(api.comments.makeCurrent, { id: waiting })
    expect(await coach.as.query(api.comments.currentCount, { clientId })).toEqual({ new: 0, current: 4 })
    expect(await t.run((ctx) => ctx.db.get('comments', waiting))).not.toHaveProperty('wasNew')
  })

  it('that are replies can’t be made current', async () => {
    const { coach, write } = await setup()
    const id = await coach.as.mutation(api.comments.reply, { to: await write('A'), text: 'B' })
    await expect(coach.as.mutation(api.comments.makeCurrent, { id })).rejects.toThrow('NOT_A_COMMENT')
  })

  it('that are settled come in the order of settling, the last first', async () => {
    const { settled, old } = await setup()
    await old('A', { settledAt: 2 })
    await old('B', { settledAt: 1 })
    expect(await settled()).toEqual(['A', 'B'])
  })

  it('stay current after a review, which reads those about the trainings only', async () => {
    const { coach, clientId, trainingId, write, current } = await setup()
    await write('A', { trainingId })
    await write('B')
    await coach.as.mutation(api.reviews.finish, { clientId, text: '' })
    expect(await current()).toEqual(['B', 'A'])
    expect(await coach.as.query(api.comments.currentCount, { clientId })).toEqual({ new: 1, current: 2 })
  })

  it('can be settled, but not answered or changed, once out of the plan; a general one always can', async () => {
    const { coach, client, clientId, trainingId, write, read, current } = await setup()
    const about = await write('A', { trainingId })
    const general = await write('B')
    await coach.as.mutation(api.trainings.remove, { id: trainingId })
    expect(await read()).toMatchObject([{ canWrite: true }, { canWrite: false, training: 'A' }])
    await expect(client.as.mutation(api.comments.update, { id: about, text: 'X' })).rejects.toThrow('TRAINING_NOT_FOUND')
    await expect(coach.as.mutation(api.comments.reply, { to: about, text: 'X' })).rejects.toThrow('TRAINING_NOT_FOUND')
    await client.as.mutation(api.comments.settle, { id: about })
    expect(await current()).toEqual(['B'])

    const reply = await coach.as.mutation(api.comments.reply, { to: general, text: 'C' })
    await coach.as.mutation(api.comments.update, { id: reply, text: 'C2' })
    await client.as.mutation(api.comments.update, { id: general, text: 'B2' })
    expect(await read()).toMatchObject([{ text: 'B2', replies: [{ text: 'C2' }] }])
    await client.as.mutation(api.comments.remove, { id: general })
    expect(await current()).toEqual([])
  })

  it('that are general stay out of the comments, and take none of their places', async () => {
    const { t, coach, clientId, trainingId, write, old } = await setup()
    for (let index = 0; index < MAX_COMMENTS_SHOWN; index++) {
      await old('Ogólna', { trainingId: undefined, clientId, newFrom: clientId })
    }
    await write('A', { trainingId })
    const read = await write('B')
    await coach.as.mutation(api.comments.markRead, { id: read })
    expect(await coach.as.query(api.comments.fresh, { clientId })).toMatchObject([{ text: 'A' }])
    expect(await coach.as.query(api.coachings.board, { weekStart: '2026-12-21' })).toMatchObject([{ remarks: { new: MAX_CARD_REMARKS + 1, newest: 'A' } }])
    expect(await coach.as.query(api.comments.earlierCount, { clientId })).toBe(0)
    expect((await coach.as.query(api.comments.earlier, { clientId, paginationOpts: page(5) })).page).toEqual([])
    expect(await t.run((ctx) => ctx.db.query('comments').collect())).toHaveLength(MAX_COMMENTS_SHOWN + 2)
  })

  it('are on the client’s card: how many are new and current, and the words of the newest new one', async () => {
    const { t, coach, client, clientId, trainingId, write } = await setup()
    const card = async (who = coach) =>
      (await who.as.query(api.coachings.board, { weekStart: '2026-12-21' }))[0]?.remarks
    expect(await card()).toEqual({ new: 0, current: 0, newest: null })

    const first = await write('A', { trainingId })
    const second = await write('Kolano\n\nboli\r\nmnie ')
    expect(await card()).toEqual({ new: 2, current: 2, newest: 'Kolano boli mnie' })

    // Answered or marked as read, it is no longer new but still current.
    await coach.as.mutation(api.comments.reply, { to: second, text: 'B' })
    expect(await card()).toEqual({ new: 1, current: 2, newest: 'A' })
    await coach.as.mutation(api.comments.markRead, { id: first })
    expect(await card()).toEqual({ new: 0, current: 2, newest: null })
    // A settled one counts nowhere, whoever settles it.
    await client.as.mutation(api.comments.settle, { id: first })
    expect(await card()).toEqual({ new: 0, current: 1, newest: null })
    const third = await write('C')
    await coach.as.mutation(api.comments.settle, { id: third })
    expect(await card()).toEqual({ new: 0, current: 1, newest: null })

    const stranger = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
    expect(await card(stranger)).toBeUndefined()
    await coach.as.mutation(api.coachings.end, { clientId })
    expect(await card()).toBeUndefined()
  })

  it('send a card only the start of a long one', async () => {
    const { coach, write } = await setup()
    await write('😀'.repeat(MAX_CARD_TEXT + 1))
    const [card] = await coach.as.query(api.coachings.board, { weekStart: '2026-12-21' })
    expect(card!.remarks.newest).toBe(`${'😀'.repeat(MAX_CARD_TEXT)}…`)
  })

  it('are counted for a card only up to one past its limit, which tells that there are more', async () => {
    const { coach, clientId, old } = await setup()
    const card = async () => (await coach.as.query(api.coachings.board, { weekStart: '2026-12-21' }))[0]!.remarks
    for (let index = 0; index < MAX_CARD_REMARKS; index++) await old('A', { newFrom: clientId })
    expect(await card()).toMatchObject({ new: MAX_CARD_REMARKS, current: MAX_CARD_REMARKS })
    for (let index = 0; index < 2; index++) await old('A', { newFrom: clientId })
    expect(await card()).toMatchObject({ new: MAX_CARD_REMARKS + 1, current: MAX_CARD_REMARKS + 1 })
  })

  it('come page by page, all of them, and are counted only so far', async () => {
    const { client, clientId, old } = await setup()
    for (let index = 0; index <= MAX_REMARKS_COUNTED; index++) {
      await old(String(index), index % 2 ? { newFrom: clientId } : {})
      await old('S', { settledAt: index })
    }
    const texts: string[] = []
    let cursor: string | null = null
    for (let isDone = false; !isDone; ) {
      const loaded: { page: { text: string }[]; isDone: boolean; continueCursor: string } = await client.as.query(
        api.comments.current, { clientId, paginationOpts: page(50, cursor) },
      )
      texts.push(...loaded.page.map(({ text }) => text))
      ;({ isDone, continueCursor: cursor } = loaded)
    }
    expect(texts).toEqual(Array.from({ length: MAX_REMARKS_COUNTED + 1 }, (_, index) => String(MAX_REMARKS_COUNTED - index)))
    // One past the limit, which tells that there are more.
    expect(await client.as.query(api.comments.remarksOf, { clientId })).toMatchObject({
      current: MAX_REMARKS_COUNTED + 1, settled: MAX_REMARKS_COUNTED + 1,
    })
    expect(await client.as.query(api.comments.currentCount, { clientId })).toEqual({
      new: MAX_REMARKS_COUNTED / 2, current: MAX_REMARKS_COUNTED + 1,
    })
  })

  it('are closed to a stranger, another client and a former coach', async () => {
    const { t, coach, client, clientId, write, read, settled } = await setup()
    const id = await write('A')
    const replyId = await coach.as.mutation(api.comments.reply, { to: id, text: 'B' })
    const fresh = await write('C')
    await client.as.mutation(api.comments.settle, { id: await write('D') })
    const next = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
    await t.run(async (ctx) => {
      await ctx.db.patch('coachings', (await ctx.db.query('coachings').unique())!._id, { endedAt: 1 })
      await ctx.db.insert('coachings', { coachId: next.userId, clientId })
    })
    const stranger = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
    const other = await signInAs(t, { role: 'client' })
    for (const who of [coach.as, stranger.as, other.as, t]) {
      expect(await who.query(api.comments.remarksOf, { clientId })).toBeNull()
      expect([await read(who), await settled(who)]).toEqual([[], []])
      expect(await who.query(api.comments.currentCount, { clientId })).toEqual({ new: 0, current: 0 })
      await expect(who.mutation(api.comments.reply, { to: id, text: 'X' })).rejects.toThrow('COMMENT_NOT_FOUND')
      await expect(who.mutation(api.comments.update, { id, text: 'X' })).rejects.toThrow('COMMENT_NOT_FOUND')
      await expect(who.mutation(api.comments.update, { id: replyId, text: 'X' })).rejects.toThrow('COMMENT_NOT_FOUND')
      await expect(who.mutation(api.comments.settle, { id })).rejects.toThrow('COMMENT_NOT_FOUND')
      await expect(who.mutation(api.comments.markRead, { id: fresh })).rejects.toThrow('COMMENT_NOT_FOUND')
      await expect(who.mutation(api.comments.remove, { id })).rejects.toThrow('COMMENT_NOT_FOUND')
    }
    // Only a client has remarks to write, and those are their own.
    await expect(coach.as.mutation(api.comments.create, { text: 'X' })).rejects.toThrow('NOT_YOUR_CLIENT')
    await expect(t.mutation(api.comments.create, { text: 'X' })).rejects.toThrow('NOT_SIGNED_IN')
    await other.as.mutation(api.comments.create, { text: 'X' })

    // The new coach has them all, but the former coach's reply stays theirs.
    expect(await settled(next.as)).toEqual(['D'])
    expect(await read(next.as)).toMatchObject([{ text: 'C' }, { text: 'A' }])
    await expect(next.as.mutation(api.comments.update, { id: replyId, text: 'X' })).rejects.toThrow('NOT_YOUR_COMMENT')
    await expect(next.as.mutation(api.comments.update, { id, text: 'X' })).rejects.toThrow('NOT_ALLOWED')
    await expect(client.as.mutation(api.comments.reply, { to: id, text: 'X' })).rejects.toThrow('NOT_ALLOWED')
  })

  it('refuse what makes no sense', async () => {
    const { coach, client, exerciseId, write } = await setup()
    await expect(write(' ')).rejects.toThrow('COMMENT_EMPTY')
    await expect(write('A', { exerciseId })).rejects.toThrow('TRAINING_NOT_FOUND')
    const reply = await coach.as.mutation(api.comments.reply, { to: await write('A'), text: 'B' })
    await expect(client.as.mutation(api.comments.settle, { id: reply })).rejects.toThrow('NOT_A_COMMENT')
    expect(await client.as.query(api.comments.remarksOf, { clientId: 'nope' })).toBeNull()
  })
})
