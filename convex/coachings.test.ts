import { expect, it } from 'vitest'
import { api } from './_generated/api'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

it('keeps the clients in the coach’s order, with new ones last', async () => {
  const t = setupTest()
  const coach = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
  const other = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
  const join = async (name: string, coachId = coach.userId) => {
    const client = await signInAs(t, { name, role: 'client' })
    await t.run((ctx) => ctx.db.insert('coachings', { coachId, clientId: client.userId }))
    return client
  }
  const names = async () => (await coach.as.query(api.coachings.clients, {})).map(({ name }) => name)
  const [a, b, c] = [await join('A'), await join('B'), await join('C')]
  const stranger = await join('X', other.userId)
  expect(await names()).toEqual(['A', 'B', 'C'])
  await coach.as.mutation(api.coachings.arrange, { clientIds: [c, stranger, a, b].map(({ userId }) => userId) })
  await join('D')
  await join('E')
  expect(await names()).toEqual(['C', 'A', 'B', 'D', 'E'])

  await expect(a.as.mutation(api.coachings.arrange, { clientIds: [] })).rejects.toThrow('NOT_A_COACH')
  await other.as.mutation(api.coachings.arrange, { clientIds: [b.userId, c.userId] })
  expect(await names()).toEqual(['C', 'A', 'B', 'D', 'E'])
})

it('tells the coach how each client is doing', async () => {
  const t = setupTest()
  const coach = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  const clientId = client.userId
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const card = async () => (await coach.as.query(api.coachings.board, { weekStart: '2026-12-14' }))[0]!
  expect(await card()).toMatchObject({ name: 'Marek', hasPlan: false, toReview: 0, remarks: { new: 0, current: 0, newest: null } })

  const a = await coach.as.mutation(api.trainings.create, { plan: { clientId }, name: 'A' })
  const b = await coach.as.mutation(api.trainings.create, { plan: { clientId }, name: 'B' })
  await coach.as.mutation(api.programs.setCycle, { plan: { clientId }, cycle: { kind: 'simple', repeats: 2 } })
  await client.as.mutation(api.trainings.complete, { id: a, step: '1', date: '2026-12-13' })
  await client.as.mutation(api.trainings.skip, { id: b, step: '1', date: '2026-12-14' })
  await client.as.mutation(api.trainings.complete, { id: b, step: '2', date: '2026-12-15' })
  expect(await card()).toMatchObject({
    hasPlan: true, step: 2, steps: 2, completed: 2, skipped: 1, all: 4, completedThisWeek: 1, toReview: 1,
  })
  await client.as.mutation(api.trainings.complete, { id: a, step: '2', date: '2026-12-15' })
  expect(await card()).toMatchObject({ step: null, completed: 3, all: 4, toReview: 2 })
  expect(await client.as.query(api.coachings.board, { weekStart: '2026-12-14' })).toEqual([])
})

it('lets the coach give a client a name that only the coach sees', async () => {
  const t = setupTest()
  const coach = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
  const other = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  const clientId = client.userId
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))

  await coach.as.mutation(api.coachings.rename, { clientId, name: '  Marek (mornings) ' })
  expect(await coach.as.query(api.coachings.clients, {})).toEqual([{ id: clientId, name: 'Marek (mornings)' }])
  expect((await coach.as.query(api.coachings.board, { weekStart: '2026-12-14' }))[0]!.name).toBe('Marek (mornings)')
  expect((await client.as.query(api.users.me, {}))?.name).toBe('Marek')

  await expect(coach.as.mutation(api.coachings.rename, { clientId, name: ' ' })).rejects.toThrow()
  await expect(other.as.mutation(api.coachings.rename, { clientId, name: 'X' })).rejects.toThrow('NOT_YOUR_CLIENT')
  await expect(client.as.mutation(api.coachings.rename, { clientId, name: 'X' })).rejects.toThrow('NOT_A_COACH')
})

it('ends a coaching, keeping the client’s plan', async () => {
  const t = setupTest()
  const coach = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
  const other = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  const clientId = client.userId
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  await coach.as.mutation(api.trainings.create, { plan: { clientId }, name: 'A' })

  await expect(other.as.mutation(api.coachings.end, { clientId })).rejects.toThrow('NOT_YOUR_CLIENT')
  await coach.as.mutation(api.coachings.end, { clientId })
  expect(await coach.as.query(api.coachings.clients, {})).toEqual([])
  expect(await client.as.query(api.coachings.coach, {})).toBeNull()
  const rows = await t.run((ctx) => ctx.db.query('trainings').collect())
  expect(rows).toHaveLength(1)
  await expect(coach.as.mutation(api.coachings.end, { clientId })).rejects.toThrow('NOT_YOUR_CLIENT')
})
