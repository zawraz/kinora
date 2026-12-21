import { describe, expect, it } from 'vitest'
import { api, internal } from './_generated/api'
import { hasRoomFor } from './model/billingPlans'
import { setupTest, signInAs } from './test.setup'

describe('billing', () => {
  it.each(['coach', 'client'] as const)('puts a %s on the free, unlimited plan by default', async (role) => {
    const { as } = await signInAs(setupTest(), { role })
    expect(await as.query(api.billing.current, {})).toEqual({
      id: 'free',
      price: { kind: 'free' },
      limits: { activeClients: null },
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
    expect(hasRoomFor({ activeClients: null }, 'activeClients', 10_000)).toBe(true)
    expect(hasRoomFor({ activeClients: 3 }, 'activeClients', 2)).toBe(true)
    expect(hasRoomFor({ activeClients: 3 }, 'activeClients', 3)).toBe(false)
  })
})
