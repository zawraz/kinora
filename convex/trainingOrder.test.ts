import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

const WEEK = { weekStart: '2026-12-14' }

/** A client who follows a plan of A, B and C. Nothing in it waits. */
async function setup() {
  const t = setupTest()
  const coach = await signInAs(t, { name: 'Ola', role: 'coach' })
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  const clientId = client.userId
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const plan = { clientId }
  const { as } = savingAtOnce(t, coach)
  const add = (name: string) => as.mutation(api.trainings.create, { plan, name })
  const [a, b, c] = [await add('A'), await add('B'), await add('C')]
  const pageOf = async (who: typeof coach, step?: string) => (await who.as.query(api.trainings.ofClient, { clientId, ...WEEK, step }))!
  const names = async (who: typeof coach, step?: string) => (await pageOf(who, step)).trainings.map(({ name }) => name).join('')
  const changes = async () => ((await pageOf(coach)).unsaved?.changes ?? []).map(({ kind, what, name }) => `${kind} ${what} ${name}`.trim())
  const move = (order: Id<'trainings'>[], step = '1') => coach.as.mutation(api.trainings.move, { plan, step, order })
  const save = () => coach.as.mutation(api.savedPlans.save, plan)
  const discard = () => coach.as.mutation(api.savedPlans.discard, plan)
  return { t, coach, client, clientId, plan, a, b, c, add, pageOf, names, changes, move, save, discard }
}

describe('the order of a plan’s trainings', () => {
  it('waits for the plan to be saved, and is then the client’s', async () => {
    const { coach, client, a, b, c, names, changes, move, save } = await setup()
    await move([c, a, b])
    expect(await names(coach)).toBe('CAB')
    expect(await names(client)).toBe('ABC')
    expect(await changes()).toEqual(['changed order'])
    await save()
    expect(await names(client)).toBe('CAB')
    expect(await names(coach)).toBe('CAB')
    expect(await changes()).toEqual([])
    expect(await client.as.query(api.savedPlans.newest, {})).toMatchObject({ changes: [{ kind: 'changed', what: 'order', name: '' }] })
  })

  it('is dropped with the other changes, and is none when it is back as it was', async () => {
    const { coach, a, b, c, names, move, discard, pageOf } = await setup()
    await move([c, a, b])
    await discard()
    expect(await names(coach)).toBe('ABC')
    await move([b, a, c])
    await move([a, b, c])
    expect((await pageOf(coach)).unsaved).toBeNull()
  })

  it('takes a new training anywhere, which is told only as new', async () => {
    const { coach, client, plan, a, b, c, names, changes, move, save, pageOf } = await setup()
    const d = await coach.as.mutation(api.trainings.create, { plan, name: 'D' })
    expect(await names(coach)).toBe('ABCD')
    await move([a, d, b, c])
    expect(await names(coach)).toBe('ADBC')
    expect(await changes()).toEqual(['added training D'])
    await coach.as.mutation(api.trainings.remove, { id: d })
    expect((await pageOf(coach)).unsaved).toBeNull()
    const e = await coach.as.mutation(api.trainings.create, { plan, name: 'E' })
    await move([e, a, b, c])
    await save()
    expect(await names(client)).toBe('EABC')
  })

  it('keeps those that wait to be removed in their places', async () => {
    const { coach, client, a, b, c, names, changes, move, save } = await setup()
    await coach.as.mutation(api.trainings.remove, { id: b })
    await move([c, b, a])
    expect(await names(coach)).toBe('CBA')
    expect((await changes()).sort()).toEqual(['changed order', 'removed training B'])
    await save()
    expect(await names(client)).toBe('CA')
  })

  it('stays when the cycle is changed, and the other way round', async () => {
    const { coach, client, plan, a, b, c, names, changes, move, save } = await setup()
    await move([c, b, a])
    await coach.as.mutation(api.programs.setCycle, { plan, cycle: { kind: 'simple', repeats: 6 } })
    expect(await changes()).toEqual(['changed order', 'changed cycle'])
    await move([b, c, a])
    expect(await changes()).toEqual(['changed order', 'changed cycle'])
    await save()
    expect(await names(client)).toBe('BCA')
  })

  it('goes with the plan when it is copied', async () => {
    const { t, coach, clientId, a, b, c, move, save } = await setup()
    await move([c, a, b])
    await save()
    const programId = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'client', clientId } })
    const copies = await t.run(async (ctx) => (await ctx.db.query('trainings').take(20)).filter((each) => each.programId === programId))
    expect(copies.map(({ name }) => name).join('')).toBe('CAB')
  })

  it('is one week’s own where the weeks differ, and set only while that week is ahead', async () => {
    const { coach, client, plan, clientId, names, move, save } = await setup()
    const week = (key: string) => ({ key, isLighter: false })
    await coach.as.mutation(api.programs.setCycle, {
      plan,
      cycle: { kind: 'periodized', mesocycles: [{ name: 'Siła', goal: '', microcycles: [week('1'), week('2')] }] },
    })
    await coach.as.mutation(api.trainings.copyPrevious, { plan, step: '2' })
    await save()
    const inWeek = async (step: string) => (await coach.as.query(api.trainings.ofClient, { clientId, ...WEEK, step }))!.trainings.map(({ id }) => id)
    const [x, y, z] = await inWeek('2')
    await move([z!, x!, y!], '2')
    await save()
    expect([await names(client, '1'), await names(client, '2')]).toEqual(['ABC', 'CAB'])
    const first = await inWeek('1')
    await expect(move(first, '2')).rejects.toThrow('OTHER_TRAININGS')
    for (const id of first) await client.as.mutation(api.trainings.complete, { id, step: '1', date: '2026-12-14' })
    await expect(move([...first].reverse(), '1')).rejects.toThrow('NOT_THIS_STEP')
  })

  it('has every training of the plan once, and is the coach’s alone to change', async () => {
    const { t, client, plan, a, b, c, move } = await setup()
    for (const order of [[a, b], [a, b, b], [a, b, c, c]]) await expect(move(order)).rejects.toThrow('OTHER_TRAININGS')
    await expect(client.as.mutation(api.trainings.move, { plan, step: '1', order: [c, b, a] })).rejects.toThrow('NOT_ALLOWED')
    const stranger = await signInAs(t, { role: 'coach' })
    await expect(stranger.as.mutation(api.trainings.move, { plan, step: '1', order: [c, b, a] })).rejects.toThrow('NOT_YOUR_CLIENT')
  })
})
