import { describe, expect, it } from 'vitest'
import { api, internal } from './_generated/api'
import { setupTest, signInAs } from './test.setup'

describe('users', () => {
  it('starts a new Google account with its name and no role', async () => {
    const t = setupTest()
    const userId = await t.mutation(internal.users.createUser, {
      method: { name: 'google', profile: { id: '1', emailVerified: true, email: 'a@example.com', name: 'Ola Nowak' } },
    })
    expect(await t.run((ctx) => ctx.db.get('users', userId))).toMatchObject({ name: 'Ola Nowak' })
  })

  it('knows nobody when signed out', async () => {
    const t = setupTest()
    expect(await t.query(api.users.me, {})).toBeNull()
    await expect(t.mutation(api.users.chooseRole, { role: 'coach' })).rejects.toThrow('NOT_SIGNED_IN')
  })

  it('saves the role once, for the signed-in user only', async () => {
    const t = setupTest()
    const ola = await signInAs(t, { name: 'Ola' })
    const jan = await signInAs(t, { name: 'Jan' })
    expect(await ola.as.query(api.users.me, {})).toEqual({ id: ola.userId, name: 'Ola', role: null })

    await ola.as.mutation(api.users.chooseRole, { role: 'coach' })
    await ola.as.mutation(api.users.chooseRole, { role: 'coach' })
    await expect(ola.as.mutation(api.users.chooseRole, { role: 'client' })).rejects.toThrow('ROLE_ALREADY_CHOSEN')

    expect(await ola.as.query(api.users.me, {})).toMatchObject({ role: 'coach' })
    expect(await jan.as.query(api.users.me, {})).toMatchObject({ role: null })
  })
})
