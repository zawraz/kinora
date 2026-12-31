import { beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import type { Part } from './model/endurance'
import type { ExerciseFields } from './model/trainings'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

const RDL: ExerciseFields = { name: 'RDL', sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts: [] }
const RUN: Part[] = [{ role: 'main', level: 'easy', seconds: 1200 }]
const DAY = '2026-12-16'
const SET = { amount: 8, kg: 60 }

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(`${DAY}T17:00:00Z`), toFake: ['Date'] })
  return () => vi.useRealTimers()
})

/** A client who follows a plan of one training, with RDL, Dipy and endurance, done in several cycles. */
async function setup() {
  const t = setupTest()
  const coach = await signInAs(t, { name: 'Ola', role: 'coach' })
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  const clientId = client.userId
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const { as } = savingAtOnce(t, coach)
  const id = await as.mutation(api.trainings.create, { plan: { clientId }, name: 'A' })
  const add = (name: string) => as.mutation(api.exercises.create, { trainingId: id, fields: { ...RDL, name } })
  const rdl = await add('RDL')
  const dips = await add('Dipy')
  await as.mutation(api.endurance.update, { id, parts: RUN })
  await as.mutation(api.programs.setCycle, { plan: { clientId }, cycle: { kind: 'simple', repeats: 3 } })
  const skip = (item: Id<'exercises'> | 'endurance', step = '1', who = client) => who.as.mutation(api.trainings.skipItem, { id, step, item })
  const skipped = async (who = client, step?: string) => {
    const { exercises, endurance } = (await who.as.query(api.trainings.ofClient, { clientId, weekStart: '2026-12-14', step }))!.trainings[0]!
    return [...exercises.filter((each) => each.isSkipped).map(({ name }) => name), ...(endurance!.isSkipped ? ['bieg'] : [])]
  }
  const record = (exerciseId: Id<'exercises'>, count = 1, date = DAY) =>
    client.as.mutation(api.results.create, { exerciseId, date, sets: Array(count).fill(SET) })
  return { t, coach, client, clientId, id, rdl, dips, skip, skipped, record }
}

describe('skipping an exercise', () => {
  it('has nothing skipped in a plan from before there were skips, whatever was done', async () => {
    const { t, rdl, record, skipped } = await setup()
    await record(rdl)
    expect(await t.run((ctx) => ctx.db.query('skippedItems').take(9))).toEqual([])
    expect(await skipped()).toEqual([])
  })

  it('is kept for the client and their coach, once however often it is pressed', async () => {
    const { t, coach, rdl, dips, skip, skipped } = await setup()
    await skip(rdl)
    await skip(rdl)
    await skip('endurance')
    expect(await skipped()).toEqual(['RDL', 'bieg'])
    expect(await skipped(coach)).toEqual(['RDL', 'bieg'])
    await skip(dips)
    expect(await t.run((ctx) => ctx.db.query('skippedItems').take(9))).toMatchObject([{ step: '1', items: [rdl, 'endurance', dips] }])
  })

  it('ends with the next set of it, and not with a corrected one', async () => {
    const { client, rdl, dips, skip, skipped, record } = await setup()
    const result = await record(rdl)
    await skip(rdl)
    await skip(dips)
    const update = (count: number) => client.as.mutation(api.results.update, { id: result, date: DAY, sets: Array(count).fill({ ...SET, kg: 70 }) })
    await update(1)
    expect(await skipped()).toEqual(['RDL', 'Dipy'])
    await update(2)
    expect(await skipped()).toEqual(['Dipy'])
    await record(dips)
    expect(await skipped()).toEqual([])
  })

  it('stays when the endurance is done, but not that of the endurance itself', async () => {
    const { client, id, rdl, skip, skipped } = await setup()
    await skip(rdl)
    await skip('endurance')
    await client.as.mutation(api.endurance.save, { id, step: '1', date: DAY, done: { planned: RUN }, isComplete: false })
    expect(await skipped()).toEqual(['RDL'])
  })

  it('is of one cycle: the next one starts without, and an old result doesn’t change it', async () => {
    const { client, id, rdl, dips, skip, skipped, record } = await setup()
    await skip(rdl)
    await client.as.mutation(api.trainings.complete, { id, step: '1', date: DAY })
    expect(await skipped()).toEqual([])
    expect(await skipped(client, '1')).toEqual(['RDL'])
    await skip(dips, '2')
    await record(dips, 1, '2026-12-10')
    expect(await skipped()).toEqual(['Dipy'])
    await expect(skip(dips, '1')).rejects.toThrow('NOT_THIS_STEP')
    await expect(skip(dips, '3')).rejects.toThrow('NOT_THIS_STEP')
  })

  it('is only the client’s to do, and only of what is in the training', async () => {
    const { t, coach, clientId, rdl, skip, skipped } = await setup()
    const stranger = await signInAs(t, { name: 'Ewa', role: 'client' })
    await expect(skip(rdl, '1', coach)).rejects.toThrow('NOT_ALLOWED')
    await expect(skip(rdl, '1', stranger)).rejects.toThrow('TRAINING_NOT_FOUND')
    const { as } = savingAtOnce(t, coach)
    const other = await as.mutation(api.trainings.create, { plan: { clientId }, name: 'B' })
    const elsewhere = await as.mutation(api.exercises.create, { trainingId: other, fields: RDL })
    await expect(skip(elsewhere)).rejects.toThrow('EXERCISE_NOT_FOUND')
    expect(await skipped()).toEqual([])
  })
})
