import { describe, expect, it } from 'vitest'
import { api, internal } from './_generated/api'
import { hasPlanWithMore, hasRoomFor } from './model/billingPlans'
import { setupTest, signInAs } from './test.setup'

describe('billing', () => {
  it.each(['coach', 'client'] as const)('puts a %s on the free, unlimited plan by default', async (role) => {
    const { as } = await signInAs(setupTest(), { role })
    expect(await as.query(api.billing.current, {})).toEqual({
      id: 'free',
      price: { kind: 'free' },
      limits: { activeClients: null, recordingsPerClient: 5 },
    })
  })

  it('has no plan for someone signed out or without a role', async () => {
    const t = setupTest()
    expect(await t.query(api.billing.current, {})).toBeNull()
    expect(await (await signInAs(t)).as.query(api.billing.current, {})).toBeNull()
  })

  it('grants a plan once, ends it, and keeps the history', async () => {
    const t = setupTest()
    const { userId, as } = await signInAs(t, { role: 'coach' })
    await t.mutation(internal.billing.grant, { userId, planId: 'free' })
    await t.mutation(internal.billing.grant, { userId, planId: 'free' })
    await t.mutation(internal.billing.endGrant, { userId })
    await t.mutation(internal.billing.endGrant, { userId })

    const grants = await t.run((ctx) => ctx.db.query('billingGrants').collect())
    expect(grants).toHaveLength(1)
    expect(grants[0]).toMatchObject({ userId, planId: 'free', endedAt: expect.any(Number) })
    expect(await as.query(api.billing.current, {})).toMatchObject({ id: 'free' })
  })

  it('refuses a plan to someone without a role', async () => {
    const t = setupTest()
    const { userId } = await signInAs(t)
    await expect(t.mutation(internal.billing.grant, { userId, planId: 'free' })).rejects.toThrow('PLAN_NOT_AVAILABLE')
  })

  it('counts what is used against a limit', () => {
    const limits = { activeClients: 3, recordingsPerClient: null }
    expect(hasRoomFor(limits, 'recordingsPerClient', 10_000)).toBe(true)
    expect(hasRoomFor(limits, 'activeClients', 2)).toBe(true)
    expect(hasRoomFor(limits, 'activeClients', 3)).toBe(false)
  })

  it('has a hidden plan with more recordings, for coaches only', async () => {
    const t = setupTest()
    const coach = await signInAs(t, { role: 'coach' })
    const client = await signInAs(t, { role: 'client' })
    await t.mutation(internal.billing.grant, { userId: coach.userId, planId: 'pro' })
    expect(await coach.as.query(api.billing.current, {})).toMatchObject({ id: 'pro', limits: { recordingsPerClient: 50 } })
    await expect(t.mutation(internal.billing.grant, { userId: client.userId, planId: 'pro' })).rejects.toThrow('PLAN_NOT_AVAILABLE')
    expect(hasPlanWithMore('free', 'coach', 'recordingsPerClient')).toBe(true)
    expect(hasPlanWithMore('pro', 'coach', 'recordingsPerClient')).toBe(false)
    expect(hasPlanWithMore('free', 'client', 'recordingsPerClient')).toBe(false)
    expect(hasPlanWithMore('free', 'coach', 'activeClients')).toBe(false)
  })
})
