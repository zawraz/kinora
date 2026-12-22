import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import type { ExerciseFields } from './model/trainings'
import { setupTest, signInAs } from './test.setup'

const DAY = '2026-12-14'
const RDL: ExerciseFields = { name: 'RDL', sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts: [] }

/** A coach and a client with two trainings, A and B. */
async function setupPlan(repeats = 1) {
  const t = setupTest()
  const coach = await signInAs(t, { name: 'Ola', role: 'coach' })
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  const clientId = client.userId
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const a = await coach.as.mutation(api.trainings.create, { clientId, name: 'A' })
  const b = await coach.as.mutation(api.trainings.create, { clientId, name: 'B' })
  const setCycle = (repeats: number) =>
    coach.as.mutation(api.programs.setCycle, { clientId, cycle: { kind: 'simple', repeats } })
  if (repeats > 1) await setCycle(repeats)
  const page = async () => (await coach.as.query(api.trainings.ofClient, { clientId, weekStart: DAY }))!
  const decisions = async () => (await page()).trainings.map(({ decision }) => decision && (decision.isSkipped ? 'skipped' : 'completed'))
  const complete = (id: Id<'trainings'>, step = '1', date = DAY) =>
    client.as.mutation(api.trainings.complete, { id, step, date })
  const skip = (id: Id<'trainings'>, step = '1', date = DAY) => client.as.mutation(api.trainings.skip, { id, step, date })
  return { t, coach, client, clientId, a, b, setCycle, page, decisions, complete, skip }
}

describe('a simple cycle', () => {
  it('goes on to the next round once every training is completed or skipped, in any order', async () => {
    const { a, b, page, decisions, complete, skip } = await setupPlan(2)
    expect(await page()).toMatchObject({ cycle: { kind: 'simple', repeats: 2 }, current: '1' })
    await complete(b)
    expect(await decisions()).toEqual([null, 'completed'])
    expect((await page()).current).toBe('1')
    await skip(a, '1', '2026-12-16')
    expect(await page()).toMatchObject({
      current: '2',
      steps: [{ key: '1', finishedOn: '2026-12-16' }, { key: '2', finishedOn: null }],
    })
    expect(await decisions()).toEqual([null, null])

    await complete(a, '2')
    await complete(b, '2')
    // Nothing repeats by itself: the last round stays on show.
    expect(await page()).toMatchObject({ current: null, shown: '2' })
    expect(await decisions()).toEqual(['completed', 'completed'])
    await expect(complete(a, '3')).rejects.toThrow('NOT_THIS_STEP')
  })

  it('counts a second press once, and lets a skipped training be done after all', async () => {
    const { t, a, b, page, decisions, complete, skip } = await setupPlan(2)
    await skip(a)
    await complete(a, '1', '2026-12-15')
    await skip(a)
    expect(await decisions()).toEqual(['completed', null])
    await complete(b)
    await complete(b)
    expect((await page()).current).toBe('2')
    expect(await decisions()).toEqual([null, null])
    expect(await t.run((ctx) => ctx.db.query('completions').take(9))).toHaveLength(2)
    await expect(complete(b, '1', 'today')).rejects.toThrow('INVALID_DATE')
  })

  it('is decided by the client only, and never by results alone', async () => {
    const { t, coach, client, clientId, a, decisions } = await setupPlan()
    const exerciseId = await coach.as.mutation(api.exercises.create, { trainingId: a, fields: RDL })
    await client.as.mutation(api.results.create, { exerciseId, date: DAY, sets: [{ amount: 8, kg: 80 }] })
    expect(await decisions()).toEqual([null, null])
    const stranger = await signInAs(t, { role: 'client' })
    const args = { id: a, step: '1', date: DAY }
    for (const decide of [api.trainings.complete, api.trainings.skip]) {
      await expect(coach.as.mutation(decide, args)).rejects.toThrow('NOT_ALLOWED')
      await expect(stranger.as.mutation(decide, args)).rejects.toThrow('NOT_YOUR_CLIENT')
    }
    const cycle = { kind: 'simple' as const, repeats: 3 }
    await expect(client.as.mutation(api.programs.setCycle, { clientId, cycle })).rejects.toThrow('NOT_ALLOWED')
    await expect(stranger.as.mutation(api.programs.setCycle, { clientId, cycle })).rejects.toThrow('NOT_YOUR_CLIENT')
  })

  it('can be made longer or shorter, but keeps the rounds begun', async () => {
    const { a, b, page, setCycle, complete } = await setupPlan(3)
    await complete(a)
    await complete(b)
    await complete(a, '2')
    await expect(setCycle(1)).rejects.toThrow('STEP_BEGUN')
    await setCycle(2)
    await complete(b, '2')
    expect((await page()).current).toBeNull()
    await setCycle(4)
    expect((await page()).current).toBe('3')
    for (const repeats of [0, 1.5, 53]) await expect(setCycle(repeats)).rejects.toThrow('INVALID_CYCLE')
  })

  it('finishes the round when the coach takes out the only training left', async () => {
    const { coach, a, b, page, complete } = await setupPlan(2)
    await complete(a)
    await coach.as.mutation(api.trainings.remove, { id: b })
    expect((await page()).current).toBe('2')
  })

  it('is one round for a plan from before cycles, which can then be changed', async () => {
    const { t, clientId, a, page, setCycle, complete } = await setupPlan()
    await t.run(async (ctx) => {
      for (const { _id } of await ctx.db.query('trainings').take(9)) await ctx.db.patch('trainings', _id, { programId: undefined })
      for (const { _id } of await ctx.db.query('programs').take(9)) await ctx.db.delete('programs', _id)
    })
    expect(await page()).toMatchObject({ cycle: { repeats: 1 }, current: '1', trainings: [{ name: 'A' }, { name: 'B' }] })
    await complete(a)
    await setCycle(2)
    expect(await page()).toMatchObject({ current: '1', trainings: [{ decision: { date: DAY } }, { decision: null }] })
    expect(await t.run((ctx) => ctx.db.query('programs').withIndex('by_clientId_and_state', (q) => q.eq('clientId', clientId)).take(9))).toHaveLength(1)
  })
})
