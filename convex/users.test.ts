import { normalizeGoogleProfile } from '@convex-dev/auth/methods/google/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, internal } from './_generated/api'
import { setupTest, signInAs } from './test.setup'

afterEach(() => vi.unstubAllEnvs())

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
    expect(await ola.as.query(api.users.me, {})).toEqual({ id: ola.userId, name: 'Ola', firstName: 'Ola', picture: null, role: null, isAdmin: false, effortScale: 'rir' })

    await ola.as.mutation(api.users.chooseRole, { role: 'coach' })
    await ola.as.mutation(api.users.chooseRole, { role: 'coach' })
    await expect(ola.as.mutation(api.users.chooseRole, { role: 'client' })).rejects.toThrow('ROLE_ALREADY_CHOSEN')

    expect(await ola.as.query(api.users.me, {})).toMatchObject({ role: 'coach' })
    expect(await jan.as.query(api.users.me, {})).toMatchObject({ role: null })
  })

  it('shows effort in the coach’s scale, to them and their current clients', async () => {
    const t = setupTest()
    const [ola, jan] = [await signInAs(t, { role: 'coach' }), await signInAs(t, { role: 'coach' })]
    const [marek, ewa] = [await signInAs(t, { role: 'client' }), await signInAs(t, { role: 'client' })]
    const coachingId = await t.run((ctx) => ctx.db.insert('coachings', { coachId: ola.userId, clientId: marek.userId }))
    const scales = () => Promise.all([ola, jan, marek, ewa].map(async ({ as }) => (await as.query(api.users.me, {}))!.effortScale))
    expect(await scales()).toEqual(['rir', 'rir', 'rir', 'rir'])
    await ola.as.mutation(api.users.setEffortScale, { scale: 'rpe' })
    expect(await scales()).toEqual(['rpe', 'rir', 'rpe', 'rir'])
    // Without a coach there is nobody to choose.
    await t.run((ctx) => ctx.db.patch('coachings', coachingId, { endedAt: 1 }))
    expect(await scales()).toEqual(['rpe', 'rir', 'rir', 'rir'])
    await expect(marek.as.mutation(api.users.setEffortScale, { scale: 'rpe' })).rejects.toThrow('NOT_A_COACH')
    await expect(t.mutation(api.users.setEffortScale, { scale: 'rpe' })).rejects.toThrow('NOT_SIGNED_IN')
  })

  it('lets an admin switch between coach and client', async () => {
    const { as } = await signInAs(setupTest(), { role: 'coach', isAdmin: true })
    await as.mutation(api.users.chooseRole, { role: 'client' })
    expect(await as.query(api.users.me, {})).toMatchObject({ role: 'client', isAdmin: true })
    await as.mutation(api.users.chooseRole, { role: 'coach' })
    expect(await as.query(api.users.me, {})).toMatchObject({ role: 'coach' })
  })

  it.each([
    { why: 'a listed address', email: 'Boss@Example.com', emailVerified: true, isAdmin: true },
    { why: 'a listed address Google did not verify', email: 'boss@example.com', emailVerified: false, isAdmin: false },
    { why: 'another address', email: 'ola@example.com', emailVerified: true, isAdmin: false },
    { why: 'no address', email: undefined, emailVerified: true, isAdmin: false },
  ])('at sign-in, $why gives admin: $isAdmin', async ({ email, emailVerified, isAdmin }) => {
    vi.stubEnv('ADMIN_EMAILS', 'other@example.com, boss@example.com')
    const t = setupTest()
    // Whatever they were before: taking someone off the list has to work too.
    const { userId, as } = await signInAs(t, { isAdmin: !isAdmin })
    await t.mutation(internal.users.onSignIn, {
      userId,
      method: { name: 'google', profile: { id: '1', email, emailVerified } },
    })
    expect(await as.query(api.users.me, {})).toMatchObject({ isAdmin })
  })

  it('keeps the Google picture up to date at every sign-in', async () => {
    const t = setupTest()
    const { userId, as } = await signInAs(t)
    const signIn = (picture?: string) =>
      t.mutation(internal.users.onSignIn, {
        userId,
        method: { name: 'google', profile: { id: '1', emailVerified: true, picture } },
      })
    await signIn('https://example.com/ola.jpg')
    expect(await as.query(api.users.me, {})).toMatchObject({ picture: 'https://example.com/ola.jpg' })
    await signIn()
    expect(await as.query(api.users.me, {})).toMatchObject({ picture: null })
  })

  it('takes the first name from the Google account at every sign-in', async () => {
    const t = setupTest()
    const { userId, as } = await signInAs(t, { name: 'Anna Maria Nowak' })
    const signIn = (givenName?: string) =>
      t.mutation(internal.users.onSignIn, {
        userId,
        method: { name: 'google', profile: { id: '1', emailVerified: true, givenName } },
      })
    // Not signed in since the first name is saved: the first word of the full one.
    expect(await as.query(api.users.me, {})).toMatchObject({ firstName: 'Anna' })
    await signIn('Anna Maria')
    expect(await as.query(api.users.me, {})).toMatchObject({ firstName: 'Anna Maria', name: 'Anna Maria Nowak' })
    await signIn()
    expect(await as.query(api.users.me, {})).toMatchObject({ firstName: 'Anna' })
  })

  it('gets the first name out of what Google sends', () => {
    // The library leaves it out; see patches/. This fails when an update drops the patch.
    expect(normalizeGoogleProfile({ sub: '1', name: 'Anna Maria Nowak', given_name: 'Anna Maria' })).toMatchObject({
      givenName: 'Anna Maria',
    })
    expect(normalizeGoogleProfile({ sub: '1' }).givenName).toBeUndefined()
  })

  it('has no admins when none are listed', async () => {
    vi.stubEnv('ADMIN_EMAILS', '')
    const t = setupTest()
    const { userId, as } = await signInAs(t)
    await t.mutation(internal.users.onSignIn, {
      userId,
      method: { name: 'google', profile: { id: '1', email: '', emailVerified: true } },
    })
    expect(await as.query(api.users.me, {})).toMatchObject({ isAdmin: false })
  })
})
