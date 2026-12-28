import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import type { Cycle } from './model/cycles'
import type { ExerciseFields } from './model/trainings'
import { setupTest, signInAs } from './test.setup'

const RDL: ExerciseFields = { name: 'RDL', sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts: [] }

/** Mesocycles with these weeks each; the last week of each is lighter. */
const periodized = (...blocks: string[][]): Cycle => ({
  kind: 'periodized',
  mesocycles: blocks.map((keys, index) => ({
    name: `M${index + 1}`,
    goal: '',
    microcycles: keys.map((key, week) => ({ key, isLighter: week === keys.length - 1 })),
  })),
})

/** A client whose plan is one training, A, in the first of three weeks in two mesocycles. */
async function setup() {
  const t = setupTest()
  const coach = await signInAs(t, { name: 'Ola', role: 'coach' })
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  const clientId = client.userId
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const plan = { clientId }
  const a = await coach.as.mutation(api.trainings.create, { plan, name: 'A' })
  await coach.as.mutation(api.exercises.create, { trainingId: a, fields: RDL })
  const setCycle = (cycle: Cycle) => coach.as.mutation(api.programs.setCycle, { plan, cycle })
  await setCycle(periodized(['1', '2'], ['3']))
  const page = async (step?: string) =>
    (await coach.as.query(api.trainings.ofClient, { clientId, weekStart: '2026-12-14', step }))!
  const complete = (id: Id<'trainings'>, step: string, date: string) =>
    client.as.mutation(api.trainings.complete, { id, step, date })
  const copyPrevious = (step: string) => coach.as.mutation(api.trainings.copyPrevious, { plan, step })
  const board = async () => (await coach.as.query(api.coachings.board, { weekStart: '2026-12-14' }))[0]!
  return { t, coach, client, clientId, plan, a, setCycle, page, complete, copyPrevious, board }
}

describe('a periodized plan', () => {
  it('copies a training with its exercises in the order they were put in', async () => {
    const { coach, client, a, page, copyPrevious } = await setup()
    const rdl = (await page()).trainings[0]!.exercises[0]!.id
    const dips = await coach.as.mutation(api.exercises.create, { trainingId: a, fields: { ...RDL, name: 'Dipy', rir: { min: 0.5, max: 2 } } })
    await client.as.mutation(api.trainings.reorder, { id: a, order: [dips, rdl] })
    await copyPrevious('2')
    const copy = (await page('2')).trainings[0]!
    expect(copy.exercises.map(({ name }) => name)).toEqual(['Dipy', 'RDL'])
    // The copy has an order of its own.
    const [first, second] = copy.exercises.map(({ id }) => id)
    expect(copy.exercises[0]!.rir).toEqual({ min: 0.5, max: 2 })
    await coach.as.mutation(api.trainings.reorder, { id: copy.id, order: [second!, first!] })
    expect((await page('1')).trainings[0]!.exercises.map(({ name }) => name)).toEqual(['Dipy', 'RDL'])
  })

  it('has its own trainings each week, copied from the week before and changed', async () => {
    const { coach, client, a, page, complete, copyPrevious, board } = await setup()
    await copyPrevious('2')
    expect(await page()).toMatchObject({
      current: '1', shown: '1', steps: [{ trainings: 1 }, { trainings: 1 }, { trainings: 0 }], trainings: [{ id: a }],
    })
    const second = (await page('2')).trainings[0]!
    await coach.as.mutation(api.exercises.update, { id: second.exercises[0]!.id, fields: { ...RDL, sets: 2 } })
    expect((await page('1')).trainings[0]!.exercises[0]!.sets).toBe(3)
    await expect(copyPrevious('2')).rejects.toThrow('STEP_NOT_EMPTY')
    await expect(copyPrevious('1')).rejects.toThrow('NO_PREVIOUS_STEP')

    // A week's training counts only in that week, and the graph goes on in the next one.
    await expect(complete(second.id, '1', '2026-12-01')).rejects.toThrow('NOT_THIS_STEP')
    const { id: exerciseId } = (await page()).trainings[0]!.exercises[0]!
    await client.as.mutation(api.results.create, { exerciseId, date: '2026-12-01', sets: [{ amount: 8, kg: 50 }] })
    await complete(a, '1', '2026-12-01')
    expect(await page()).toMatchObject({
      current: '2', trainings: [{ id: second.id, exercises: [{ sets: 2, results: [{ date: '2026-12-01' }] }] }],
    })
    expect(await board()).toMatchObject({ step: 2, steps: 3, completed: 1, all: 2, isStepEmpty: false })
  })

  it('waits for the coach when the next week is empty, without finishing it', async () => {
    const { t, a, page, complete, copyPrevious, board } = await setup()
    await complete(a, '1', '2026-12-01')
    expect(await page()).toMatchObject({ current: '2', trainings: [] })
    expect(await board()).toMatchObject({ hasPlan: true, step: 2, isStepEmpty: true })
    expect(await t.run((ctx) => ctx.db.query('finishedSteps').take(9))).toHaveLength(1)
    await copyPrevious('2')
    expect(await board()).toMatchObject({ isStepEmpty: false })
  })

  it('changes only ahead of the client', async () => {
    const { coach, plan, a, setCycle, page, complete, copyPrevious } = await setup()
    await copyPrevious('2')
    await copyPrevious('3')
    await complete(a, '1', '2026-12-01')
    for (const cycle of [periodized(['2'], ['3']), periodized(['9', '1', '2']), { kind: 'simple', repeats: 3 } as const]) {
      await expect(setCycle(cycle)).rejects.toThrow('STEP_BEGUN')
    }
    await expect(coach.as.mutation(api.trainings.create, { plan, name: 'X', step: '1' })).rejects.toThrow('NOT_THIS_STEP')
    await expect(coach.as.mutation(api.trainings.create, { plan, name: 'X' })).rejects.toThrow('NOT_THIS_STEP')
    // Week 3 goes with its trainings, and a new one starts empty.
    await setCycle(periodized(['1', '2'], ['4', '5']))
    expect((await page()).steps).toMatchObject([
      { key: '1', trainings: 1 }, { key: '2', trainings: 1 }, { key: '4', trainings: 0 }, { key: '5', trainings: 0 },
    ])
  })

  it('refuses a cycle that makes no sense', async () => {
    const { setCycle } = await setup()
    const weeks = Array.from({ length: 53 }, (_, index) => String(index + 1))
    for (const cycle of [periodized(), periodized(['1'], []), periodized(['1', '1']), periodized(['x']), periodized(weeks)]) {
      await expect(setCycle(cycle)).rejects.toThrow('INVALID_CYCLE')
    }
    const nameless = periodized(['1'])
    if (nameless.kind === 'periodized') nameless.mesocycles[0]!.name = ' '
    await expect(setCycle(nameless)).rejects.toThrow('NAME_MISSING')
  })

  it('becomes a simple one with the trainings of its first week', async () => {
    const { coach, plan, setCycle, page, copyPrevious } = await setup()
    await copyPrevious('2')
    await coach.as.mutation(api.trainings.create, { plan, name: 'B', step: '2' })
    await setCycle({ kind: 'simple', repeats: 2 })
    expect(await page()).toMatchObject({ steps: [{ trainings: 1 }, { trainings: 1 }], trainings: [{ name: 'A' }] })
  })

  it('is copied with all its weeks', async () => {
    const { coach, clientId, copyPrevious } = await setup()
    await copyPrevious('2')
    const draft = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'client', clientId } })
    expect(await coach.as.query(api.programs.prepared, { id: draft, step: '2' })).toMatchObject({
      shown: '2', steps: [{ trainings: 1 }, { trainings: 1 }, { trainings: 0 }], trainings: [{ name: 'A' }],
    })
  })

  it('is reviewed week by week, over its mesocycle', async () => {
    const { coach, clientId, a, page, complete, copyPrevious } = await setup()
    await copyPrevious('2')
    await copyPrevious('3')
    const pending = async () => (await coach.as.query(api.reviews.pending, { clientId }))!
    await complete(a, '1', '2026-12-01')
    await complete((await page()).trainings[0]!.id, '2', '2026-12-08')
    expect(await pending()).toMatchObject({ cycleFrom: '', steps: [{ place: { number: 1, mesocycle: 'M1' } }, {}] })
    for (const { id } of (await pending()).steps) {
      await coach.as.mutation(api.reviews.finish, { clientId, stepId: id, text: '' })
    }
    expect(await pending()).toMatchObject({ cycleFrom: '2026-12-09', programFrom: '', steps: [] })
  })

  it('tells the client only of changes to the week they are at', async () => {
    const { coach, client, clientId, plan, a, page, complete, copyPrevious } = await setup()
    await copyPrevious('2')
    await complete(a, '1', '2026-12-01')
    await coach.as.mutation(api.trainings.create, { plan, name: 'Now', step: '2' })
    await coach.as.mutation(api.trainings.create, { plan, name: 'Later', step: '3' })
    await coach.as.mutation(api.reviews.finish, { clientId, text: '' })
    expect((await client.as.query(api.reviews.mine, {}))[0]!.changes).toMatchObject([{ name: 'Now' }])
    expect((await page()).trainings).toHaveLength(2)
  })
})
