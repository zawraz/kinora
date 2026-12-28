import { afterEach, describe, expect, it, vi } from 'vitest'
import { api } from './_generated/api'
import { BILLING_PLANS } from './model/billingPlans'
import { setupTest, signInAs } from './test.setup'

type Backend = ReturnType<typeof setupTest>

/** A coach and their invitation code. */
async function setupCoach(t: Backend, name = 'Ola Nowak', isAdmin = false) {
  const coach = await signInAs(t, { name, role: 'coach', isAdmin })
  await coach.as.mutation(api.invitations.create, {})
  const code = await coach.as.query(api.invitations.mine, {})
  return { ...coach, code: code! }
}

afterEach(() => vi.restoreAllMocks())

describe('invitations', () => {
  it('gives a coach one code, which stays until they replace it', async () => {
    const t = setupTest()
    const coach = await signInAs(t, { role: 'coach' })
    expect(await coach.as.query(api.invitations.mine, {})).toBeNull()
    await expect(coach.as.mutation(api.invitations.replace, {})).rejects.toThrow('INVITATION_NOT_FOUND')

    await coach.as.mutation(api.invitations.create, {})
    const first = await coach.as.query(api.invitations.mine, {})
    expect(first).toMatch(/^[a-z1-9]{14}$/)
    await coach.as.mutation(api.invitations.create, {})
    expect(await coach.as.query(api.invitations.mine, {})).toBe(first)

    await coach.as.mutation(api.invitations.replace, {})
    const second = await coach.as.query(api.invitations.mine, {})
    expect(second).not.toBe(first)
    expect(await t.query(api.invitations.open, { code: first! })).toBeNull()
    expect(await t.query(api.invitations.open, { code: second! })).toMatchObject({ status: 'open' })
  })

  it('is for coaches only to make', async () => {
    const t = setupTest()
    const client = await signInAs(t, { role: 'client' })
    await expect(client.as.mutation(api.invitations.create, {})).rejects.toThrow('NOT_A_COACH')
    await expect(client.as.mutation(api.invitations.replace, {})).rejects.toThrow('NOT_A_COACH')
    await expect(t.mutation(api.invitations.create, {})).rejects.toThrow('NOT_SIGNED_IN')
    expect(await client.as.query(api.invitations.mine, {})).toBeNull()
  })

  it('shows who invites before signing in, and lets nobody join signed out', async () => {
    const t = setupTest()
    const { code } = await setupCoach(t)
    expect(await t.query(api.invitations.open, { code })).toEqual({ coachName: 'Ola Nowak', status: 'open' })
    expect(await t.query(api.invitations.open, { code: 'nope' })).toBeNull()
    await expect(t.mutation(api.invitations.accept, { code })).rejects.toThrow('NOT_SIGNED_IN')
  })

  it('makes a new user a client of the coach, once', async () => {
    const t = setupTest()
    const coach = await setupCoach(t)
    const marek = await signInAs(t, { name: 'Marek' })
    await expect(marek.as.mutation(api.invitations.accept, { code: 'nope' })).rejects.toThrow('INVITATION_NOT_FOUND')

    await marek.as.mutation(api.invitations.accept, { code: coach.code })
    await marek.as.mutation(api.invitations.accept, { code: coach.code })

    expect(await marek.as.query(api.users.me, {})).toMatchObject({ role: 'client' })
    expect(await marek.as.query(api.coachings.coach, {})).toEqual({ name: 'Ola Nowak' })
    expect(await marek.as.query(api.invitations.open, { code: coach.code })).toMatchObject({ status: 'joined' })
    expect(await coach.as.query(api.coachings.clients, {})).toEqual([{ id: marek.userId, name: 'Marek' }])
  })

  it('takes many clients with one code, and shows them to their coach only', async () => {
    const t = setupTest()
    const coach = await setupCoach(t)
    const other = await setupCoach(t, 'Jan')
    for (const name of ['Marek', 'Ania']) {
      const client = await signInAs(t, { name, role: 'client' })
      await client.as.mutation(api.invitations.accept, { code: coach.code })
      expect(await client.as.query(api.coachings.clients, {})).toEqual([])
    }
    expect((await coach.as.query(api.coachings.clients, {})).map(({ name }) => name)).toEqual(['Marek', 'Ania'])
    expect(await other.as.query(api.coachings.clients, {})).toEqual([])
    expect(await t.query(api.coachings.clients, {})).toEqual([])
    expect(await t.query(api.coachings.coach, {})).toBeNull()
  })

  it('turns away coaches and clients of another coach', async () => {
    const t = setupTest()
    const coach = await setupCoach(t)
    const other = await setupCoach(t, 'Jan')
    const marek = await signInAs(t, { role: 'client' })
    await marek.as.mutation(api.invitations.accept, { code: other.code })

    for (const [who, status] of [[other, 'forClients'], [coach, 'forClients'], [marek, 'hasOtherCoach']] as const) {
      expect(await who.as.query(api.invitations.open, { code: coach.code })).toMatchObject({ status })
      await expect(who.as.mutation(api.invitations.accept, { code: coach.code })).rejects.toThrow(status)
    }
    expect(await coach.as.query(api.coachings.clients, {})).toEqual([])
    expect(await marek.as.query(api.coachings.coach, {})).toEqual({ name: 'Jan' })
  })

  it('lets an admin accept their own invitation, to try both sides', async () => {
    const t = setupTest()
    const admin = await setupCoach(t, 'Ola Nowak', true)
    await admin.as.mutation(api.invitations.accept, { code: admin.code })
    expect(await admin.as.query(api.users.me, {})).toMatchObject({ role: 'client' })
    expect(await admin.as.query(api.coachings.coach, {})).toEqual({ name: 'Ola Nowak' })
    await admin.as.mutation(api.users.chooseRole, { role: 'coach' })
    expect(await admin.as.query(api.coachings.clients, {})).toEqual([{ id: admin.userId, name: 'Ola Nowak' }])
  })

  it('stops at the number of clients the billing plan includes', async () => {
    const t = setupTest()
    const coach = await setupCoach(t)
    vi.spyOn(BILLING_PLANS.free, 'limits', 'get').mockReturnValue({ activeClients: 1, recordingsPerClient: 5 })
    const [marek, ania] = [await signInAs(t), await signInAs(t)]
    await marek.as.mutation(api.invitations.accept, { code: coach.code })
    expect(await ania.as.query(api.invitations.open, { code: coach.code })).toMatchObject({ status: 'coachIsFull' })
    await expect(ania.as.mutation(api.invitations.accept, { code: coach.code })).rejects.toThrow('coachIsFull')
  })
})
