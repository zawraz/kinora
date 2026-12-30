import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { MAX_COMMENTS_SHOWN, MAX_REMARKS_COUNTED } from './model/comments'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

const FIELDS = { name: 'RDL', sets: 3, measure: 'reps', target: '', note: '', bodyParts: [] } as const

async function setup() {
  const t = setupTest()
  const coach = savingAtOnce(t, await signInAs(t, { name: 'Ola', role: 'coach' }))
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId: client.userId }))
  const trainingId = await coach.as.mutation(api.trainings.create, { plan: { clientId: client.userId }, name: 'A' })
  const exerciseId = await coach.as.mutation(api.exercises.create, { trainingId, fields: { ...FIELDS, bodyParts: [] } })
  return { t, coach, client, trainingId, exerciseId }
}

describe('comments', () => {
  it('go from the client to the coach, on an exercise and on a training, and get replies', async () => {
    const { coach, client, trainingId, exerciseId } = await setup()
    const id = await client.as.mutation(api.comments.create, { trainingId, exerciseId, text: ' Boli kolano ' })
    await client.as.mutation(api.comments.create, { trainingId, text: 'Super trening' })
    await coach.as.mutation(api.comments.reply, { to: id, text: 'Zmniejsz ciężar' })

    expect(await coach.as.query(api.comments.list, { trainingId, exerciseId })).toMatchObject([
      { id, text: 'Boli kolano', authorName: 'Marek', isMine: false, replies: [{ text: 'Zmniejsz ciężar', isMine: true }] },
    ])
    expect(await client.as.query(api.comments.list, { trainingId, exerciseId })).toMatchObject([
      { isMine: true, replies: [{ authorName: 'Ola', isMine: false }] },
    ])
    expect(await coach.as.query(api.comments.list, { trainingId })).toMatchObject([{ text: 'Super trening', replies: [] }])
    const page = await coach.as.query(api.trainings.ofClient, { clientId: client.userId, weekStart: '2026-12-14' })
    expect(page!.trainings[0]).toMatchObject({ hasComments: true, exercises: [{ hasComments: true }] })
  })

  it('are new to the coach until they reply or mark them as read', async () => {
    const { t, coach, client, trainingId, exerciseId } = await setup()
    const fresh = () => coach.as.query(api.comments.fresh, { clientId: client.userId })
    const first = await client.as.mutation(api.comments.create, { trainingId, exerciseId, text: 'A' })
    const second = await client.as.mutation(api.comments.create, { trainingId, text: 'B' })
    expect(await fresh()).toMatchObject([
      { id: first, training: 'A', exercise: 'RDL', canReply: true },
      { id: second, training: 'A', exercise: null },
    ])
    await coach.as.mutation(api.comments.reply, { to: first, text: 'C' })
    expect(await fresh()).toMatchObject([{ id: second }])
    // Still there to read once the training is out of the plan.
    await coach.as.mutation(api.trainings.remove, { id: trainingId })
    expect(await fresh()).toMatchObject([{ id: second, canReply: false }])

    const other = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
    await expect(client.as.mutation(api.comments.markRead, { id: second })).rejects.toThrow('NOT_ALLOWED')
    await expect(other.as.mutation(api.comments.markRead, { id: second })).rejects.toThrow('COMMENT_NOT_FOUND')
    expect(await client.as.query(api.comments.fresh, { clientId: client.userId })).toEqual([])
    expect(await other.as.query(api.comments.fresh, { clientId: client.userId })).toEqual([])
    await coach.as.mutation(api.comments.markRead, { id: second })
    expect(await fresh()).toEqual([])
  })

  it('that are new are counted for the navigation, up to one past those shown, for the coach only', async () => {
    const { t, coach, client, trainingId } = await setup()
    const clientId = client.userId
    const count = (who: Pick<typeof t, 'query'> = coach.as) => who.query(api.comments.freshCount, { clientId })
    expect(await count()).toBe(0)
    await client.as.mutation(api.comments.create, { trainingId, text: 'A' })
    // A general one is among the remarks instead.
    await client.as.mutation(api.comments.create, { text: 'B' })
    expect(await count()).toBe(1)
    await t.run(async (ctx) => {
      for (let index = 0; index <= MAX_COMMENTS_SHOWN; index++) {
        await ctx.db.insert('comments', { trainingId, authorId: clientId, newFrom: clientId, text: String(index) })
      }
    })
    expect(await count()).toBe(MAX_COMMENTS_SHOWN + 1)
    expect(await coach.as.query(api.comments.fresh, { clientId })).toHaveLength(MAX_COMMENTS_SHOWN)

    const stranger = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
    await coach.as.mutation(api.coachings.end, { clientId })
    for (const who of [stranger.as, client.as, coach.as, t]) expect(await count(who)).toBe(0)
  })

  it('can be changed and deleted by their author only', async () => {
    const { t, coach, client, trainingId } = await setup()
    const id = await client.as.mutation(api.comments.create, { trainingId, text: 'A' })
    const replyId = await coach.as.mutation(api.comments.reply, { to: id, text: 'B' })
    await expect(coach.as.mutation(api.comments.update, { id, text: 'X' })).rejects.toThrow('NOT_ALLOWED')
    await expect(coach.as.mutation(api.comments.remove, { id })).rejects.toThrow('NOT_ALLOWED')
    await expect(client.as.mutation(api.comments.update, { id: replyId, text: 'X' })).rejects.toThrow('NOT_ALLOWED')
    await expect(client.as.mutation(api.comments.remove, { id: replyId })).rejects.toThrow('NOT_ALLOWED')

    await client.as.mutation(api.comments.update, { id, text: 'A2' })
    await coach.as.mutation(api.comments.update, { id: replyId, text: 'B2' })
    expect(await client.as.query(api.comments.list, { trainingId })).toMatchObject([{ text: 'A2', replies: [{ text: 'B2' }] }])
    await client.as.mutation(api.comments.remove, { id })
    expect(await t.run((ctx) => ctx.db.query('comments').collect())).toEqual([])
    await expect(client.as.mutation(api.comments.remove, { id })).rejects.toThrow('COMMENT_NOT_FOUND')
  })

  it('leaves a former coach’s replies to them, out of the new coach’s reach', async () => {
    const { t, coach, client, trainingId } = await setup()
    const id = await client.as.mutation(api.comments.create, { trainingId, text: 'A' })
    const replyId = await coach.as.mutation(api.comments.reply, { to: id, text: 'B' })
    const next = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
    await t.run(async (ctx) => {
      await ctx.db.patch('coachings', (await ctx.db.query('coachings').unique())!._id, { endedAt: 1 })
      await ctx.db.insert('coachings', { coachId: next.userId, clientId: client.userId })
    })
    await expect(next.as.mutation(api.comments.update, { id: replyId, text: 'X' })).rejects.toThrow('NOT_YOUR_COMMENT')
    await expect(coach.as.mutation(api.comments.remove, { id: replyId })).rejects.toThrow('COMMENT_NOT_FOUND')
    expect(await coach.as.query(api.comments.list, { trainingId })).toEqual([])
    expect(await next.as.query(api.comments.list, { trainingId })).toHaveLength(1)
  })

  it('are closed to everyone else, and to the wrong side', async () => {
    const { t, coach, client, trainingId, exerciseId } = await setup()
    const to = await client.as.mutation(api.comments.create, { trainingId, text: 'A' })
    for (const who of [(savingAtOnce(t, await signInAs(t, { role: 'coach' }))).as, (await signInAs(t, { role: 'client' })).as, t]) {
      expect(await who.query(api.comments.list, { trainingId })).toEqual([])
      await expect(who.mutation(api.comments.create, { trainingId, exerciseId, text: 'X' })).rejects.toThrow('TRAINING_NOT_FOUND')
      await expect(who.mutation(api.comments.reply, { to, text: 'X' })).rejects.toThrow('COMMENT_NOT_FOUND')
      await expect(who.mutation(api.comments.update, { id: to, text: 'X' })).rejects.toThrow('COMMENT_NOT_FOUND')
      await expect(who.mutation(api.comments.remove, { id: to })).rejects.toThrow('COMMENT_NOT_FOUND')
    }
    await expect(coach.as.mutation(api.comments.create, { trainingId, text: 'X' })).rejects.toThrow('NOT_ALLOWED')
    await expect(client.as.mutation(api.comments.reply, { to, text: 'X' })).rejects.toThrow('NOT_ALLOWED')
  })

  it('refuses what makes no sense', async () => {
    const { coach, client, trainingId, exerciseId } = await setup()
    const comment = (text: string) => client.as.mutation(api.comments.create, { trainingId, text })
    await expect(comment('  ')).rejects.toThrow('COMMENT_EMPTY')
    await expect(comment('x'.repeat(1001))).rejects.toThrow('TOO_LONG')
    const other = await coach.as.mutation(api.trainings.create, { plan: { clientId: client.userId }, name: 'B' })
    await expect(
      client.as.mutation(api.comments.create, { trainingId: other, exerciseId, text: 'X' }),
    ).rejects.toThrow('EXERCISE_NOT_FOUND')
    const replyId = await coach.as.mutation(api.comments.reply, { to: await comment('A'), text: 'B' })
    await expect(coach.as.mutation(api.comments.reply, { to: replyId, text: 'C' })).rejects.toThrow('NOT_A_COMMENT')
  })
})

describe('a client’s earlier comments', () => {
  const page = (numItems: number, cursor: string | null = null) => ({ numItems, cursor })

  it('are what the coach has answered or read, newest first, with the replies', async () => {
    const { coach, client, trainingId, exerciseId } = await setup()
    const clientId = client.userId
    const write = (text: string, on: object = {}) =>
      client.as.mutation(api.comments.create, { trainingId, text, ...on })
    const answered = await write('A', { exerciseId })
    const read = await write('B')
    await write('C')
    await coach.as.mutation(api.comments.reply, { to: answered, text: 'D' })
    await coach.as.mutation(api.comments.markRead, { id: read })

    const first = await coach.as.query(api.comments.earlier, { clientId, paginationOpts: page(1) })
    expect(first.page).toMatchObject([{ id: read, text: 'B', training: 'A', exercise: null, replies: [], canChange: true }])
    const second = await coach.as.query(api.comments.earlier, { clientId, paginationOpts: page(5, first.continueCursor) })
    expect(second).toMatchObject({
      isDone: true,
      page: [{ id: answered, authorName: 'Marek', exercise: 'RDL', replies: [{ text: 'D', isMine: true }] }],
    })
    expect(await coach.as.query(api.comments.earlierCount, { clientId })).toBe(2)

    // Still there to read once the training is out of the plan, but closed to changes.
    await coach.as.mutation(api.trainings.remove, { id: trainingId })
    const { page: left } = await coach.as.query(api.comments.earlier, { clientId, paginationOpts: page(5) })
    expect(left).toMatchObject([{ canChange: false }, { canChange: false, replies: [{ isMine: true }] }])
  })

  it('come once each, also when one is read between two pages', async () => {
    const { coach, client, trainingId } = await setup()
    const clientId = client.userId
    const ids: Id<'comments'>[] = []
    for (const text of ['1', '2', '3', '4', '5', '6']) {
      ids.push(await client.as.mutation(api.comments.create, { trainingId, text }))
    }
    const read = (text: string) => coach.as.mutation(api.comments.markRead, { id: ids[Number(text) - 1]! })
    for (const text of ['1', '3', '4', '6']) await read(text)
    const load = async (paginationOpts: ReturnType<typeof page> & { endCursor?: string }) => {
      const loaded = await coach.as.query(api.comments.earlier, { clientId, paginationOpts })
      return { texts: loaded.page.map(({ text }) => text), next: loaded.continueCursor }
    }
    const first = await load(page(2))
    expect(first.texts).toEqual(['6', '4'])
    // One belongs among those already loaded, the other among those to come.
    await read('5')
    await read('2')
    expect((await load(page(5, first.next))).texts).toEqual(['3', '2', '1'])
    // The app keeps the first page up to where the second one starts.
    expect((await load({ ...page(2), endCursor: first.next })).texts).toEqual(['6', '5', '4'])
  })

  it('are counted only up to one past the limit, which tells that there are more', async () => {
    const { t, coach, client, trainingId } = await setup()
    await t.run(async (ctx) => {
      for (let index = 0; index <= MAX_REMARKS_COUNTED + 1; index++) {
        await ctx.db.insert('comments', { trainingId, authorId: client.userId, text: String(index) })
      }
    })
    expect(await coach.as.query(api.comments.earlierCount, { clientId: client.userId })).toBe(MAX_REMARKS_COUNTED + 1)
  })

  it('are for the current coach only', async () => {
    const { t, coach, client, trainingId } = await setup()
    const clientId = client.userId
    const id = await client.as.mutation(api.comments.create, { trainingId, text: 'A' })
    await coach.as.mutation(api.comments.reply, { to: id, text: 'B' })
    const next = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
    const stranger = await signInAs(t, { role: 'client' })
    const seen = async (who: Pick<typeof t, 'query'>) => [
      (await who.query(api.comments.earlier, { clientId, paginationOpts: page(5) })).page.length,
      await who.query(api.comments.earlierCount, { clientId }),
    ]
    expect(await seen(coach.as)).toEqual([1, 1])
    for (const who of [next.as, stranger.as, client.as, t]) expect(await seen(who)).toEqual([0, 0])

    await t.run(async (ctx) => {
      await ctx.db.patch('coachings', (await ctx.db.query('coachings').unique())!._id, { endedAt: 1 })
      await ctx.db.insert('coachings', { coachId: next.userId, clientId })
    })
    expect(await seen(coach.as)).toEqual([0, 0])
    const { page: shown } = await next.as.query(api.comments.earlier, { clientId, paginationOpts: page(5) })
    // The former coach's reply stays theirs.
    expect(shown).toMatchObject([{ replies: [{ authorName: 'Ola', isMine: false }] }])
  })

  it('are none for an address that is no client', async () => {
    const { coach } = await setup()
    expect(await coach.as.query(api.comments.earlier, { clientId: 'nope', paginationOpts: page(5) })).toMatchObject({ page: [], isDone: true })
    expect(await coach.as.query(api.comments.earlierCount, { clientId: 'nope' })).toBe(0)
  })
})
