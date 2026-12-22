import { expect, it } from 'vitest'
import { api } from './_generated/api'
import { setupTest, signInAs } from './test.setup'

it('keeps the clients in the coach’s order, with new ones last', async () => {
  const t = setupTest()
  const coach = await signInAs(t, { role: 'coach' })
  const other = await signInAs(t, { role: 'coach' })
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
