import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import type { ExerciseFields } from './model/trainings'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

const RDL: ExerciseFields = { name: 'RDL', sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts: [] }
const DAY = '2026-12-14'
const WEEK = { weekStart: DAY }

/** A client who follows a plan of A, with RDL and Dipy, and B, for two rounds. Nothing in it waits. */
async function setup() {
  const t = setupTest()
  const coach = await signInAs(t, { name: 'Ola', role: 'coach' })
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  const clientId = client.userId
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const plan = { clientId }
  const { as } = savingAtOnce(t, coach)
  const a = await as.mutation(api.trainings.create, { plan, name: 'A' })
  const b = await as.mutation(api.trainings.create, { plan, name: 'B' })
  const rdl = await as.mutation(api.exercises.create, { trainingId: a, fields: RDL })
  const dips = await as.mutation(api.exercises.create, { trainingId: a, fields: { ...RDL, name: 'Dipy' } })
  await as.mutation(api.programs.setCycle, { plan, cycle: { kind: 'simple', repeats: 2 } })

  const pageOf = async (who: typeof coach, step?: string) => (await who.as.query(api.trainings.ofClient, { clientId, ...WEEK, step }))!
  const seen = (step?: string) => pageOf(client, step)
  const planned = (step?: string) => pageOf(coach, step)
  const changes = async () => ((await planned()).unsaved?.changes ?? []).map(({ kind, what, name }) => `${kind} ${what} ${name}`.trim())
  const save = () => coach.as.mutation(api.savedPlans.save, plan)
  const discard = () => coach.as.mutation(api.savedPlans.discard, plan)
  const news = () => client.as.query(api.savedPlans.newest, {})
  const complete = (id: Id<'trainings'>, step = '1') => client.as.mutation(api.trainings.complete, { id, step, date: DAY })
  const setCycle = (repeats: number) => coach.as.mutation(api.programs.setCycle, { plan, cycle: { kind: 'simple', repeats } })
  const isUnsaved = async () => (await coach.as.query(api.coachings.board, WEEK))[0]!.isUnsaved
  return { t, coach, client, clientId, plan, a, b, rdl, dips, seen, planned, changes, save, discard, news, complete, setCycle, isUnsaved }
}
type Setup = Awaited<ReturnType<typeof setup>>

/** One change of every kind. */
async function changeAll({ coach, plan, a, b, rdl, dips, setCycle }: Setup) {
  const change = coach.as.mutation
  await change(api.exercises.update, { id: rdl, fields: { ...RDL, sets: 5, rir: { min: 1, max: 2 } } })
  await change(api.exercises.remove, { id: dips })
  const row = await change(api.exercises.create, { trainingId: a, fields: { ...RDL, name: 'Wiosłowanie' } })
  await change(api.trainings.rename, { id: b, name: 'Góra' })
  const c = await change(api.trainings.create, { plan, name: 'C' })
  const inC = await change(api.exercises.create, { trainingId: c, fields: RDL })
  await setCycle(4)
  return { row, c, inC }
}
const ALL = [
  'changed exercise RDL', 'removed exercise Dipy', 'added exercise Wiosłowanie', 'changed training Góra', 'added training C', 'changed cycle',
]
const names = (page: { trainings: { name: string; exercises: { name: string }[] }[] }) =>
  page.trainings.map(({ name, exercises }) => [name, ...exercises.map((exercise) => exercise.name)])

describe('changes to the plan a client follows', () => {
  it('wait for the coach to save them: the client has the plan as it was', async () => {
    const all = await setup()
    const before = await all.seen()
    expect(await all.isUnsaved()).toBe(false)
    await changeAll(all)
    expect(await all.seen()).toEqual(before)
    expect(before).toMatchObject({ unsaved: null, cycle: { repeats: 2 } })
    expect(await all.news()).toMatchObject({ changes: [{ what: 'cycle' }] })
    expect(await all.isUnsaved()).toBe(true)
  })

  it('show the coach the plan as it will be, with what is new, changed and removed', async () => {
    const all = await setup()
    await changeAll(all)
    const page = await all.planned()
    expect(await all.changes()).toEqual(ALL)
    expect(page).toMatchObject({ cycle: { repeats: 4 }, steps: [{ trainings: 3 }, {}, {}, {}] })
    expect(names(page)).toEqual([['A', 'RDL', 'Dipy', 'Wiosłowanie'], ['Góra'], ['C', 'RDL']])
    expect(page.trainings.map(({ mark }) => mark)).toEqual([undefined, 'changed', 'added'])
    expect(page.trainings[0]!.exercises.map(({ mark, sets }) => [mark, sets])).toEqual([['changed', 5], ['removed', 3], ['added', 3]])
  })

  it('arrive all at once, and the client is told what they are', async () => {
    const all = await setup()
    const { row, c } = await changeAll(all)
    await all.save()
    const page = await all.seen()
    expect(names(page)).toEqual([['A', 'RDL', 'Wiosłowanie'], ['Góra'], ['C', 'RDL']])
    expect(page.trainings[0]!.exercises).toMatchObject([{ id: all.rdl, sets: 5, rir: { min: 1, max: 2 } }, { id: row }])
    expect(page.trainings[2]!.id).toBe(c)
    expect(page.cycle).toEqual({ kind: 'simple', repeats: 4 })
    expect((await all.planned()).unsaved).toBeNull()
    expect(await all.isUnsaved()).toBe(false)
    expect((await all.news())).toMatchObject({ coachName: 'Ola', changes: ALL.map((each) => ({ kind: each.split(' ')[0] })) })
    // Pressed twice: nothing more to tell.
    const { id } = (await all.news())!
    await all.save()
    expect((await all.news())!.id).toBe(id)
  })

  it('are all gone once the coach discards them', async () => {
    const all = await setup()
    const rows = () => all.t.run(async (ctx) => [await ctx.db.query('trainings').take(50), await ctx.db.query('exercises').take(50), await ctx.db.query('programs').take(50)])
    const before = await rows()
    await changeAll(all)
    await all.coach.as.mutation(api.trainings.reorder, { id: all.a, order: (await all.planned()).trainings[0]!.exercises.map(({ id }) => id).reverse() })
    await all.discard()
    expect(await rows()).toEqual(before)
    await all.discard()
  })

  it('are also the rest and what the sets are done against', async () => {
    const { coach, rdl, seen, planned, changes, save } = await setup()
    const change = (fields: object) => coach.as.mutation(api.exercises.update, { id: rdl, fields: { ...RDL, weight: '', ...fields } })
    const plain = { load: 'kg', level: '', rest: null }
    await change(plain)
    expect(await changes()).toEqual([])
    await change({ load: 'level', level: '5–7', rest: 90 })
    expect(await changes()).toEqual(['changed exercise RDL'])
    expect((await seen()).trainings[0]!.exercises[0]).not.toHaveProperty('rest')
    expect((await planned()).trainings[0]!.exercises[0]).toMatchObject({ load: 'level', level: '5–7', rest: 90 })
    await save()
    expect((await seen()).trainings[0]!.exercises[0]).toMatchObject({ load: 'level', level: '5–7', rest: 90 })
    await change(plain)
    expect((await planned()).trainings[0]!.exercises[0]).not.toHaveProperty('rest')
    await save()
    for (const field of ['load', 'rest']) expect((await seen()).trainings[0]!.exercises[0]).not.toHaveProperty(field)
  })

  it('are none when everything is back as it was', async () => {
    const all = await setup()
    const { coach, a, rdl, dips, plan, changes, setCycle } = all
    const change = coach.as.mutation
    await change(api.exercises.update, { id: rdl, fields: { ...RDL, sets: 5 } })
    await change(api.exercises.update, { id: rdl, fields: RDL })
    await change(api.trainings.rename, { id: a, name: 'Inny' })
    await change(api.trainings.rename, { id: a, name: 'A' })
    await setCycle(5)
    await setCycle(2)
    const added = await change(api.exercises.create, { trainingId: a, fields: RDL })
    await change(api.trainings.reorder, { id: a, order: [added, rdl, dips] })
    await change(api.exercises.remove, { id: added })
    await change(api.trainings.remove, { id: await change(api.trainings.create, { plan, name: 'C' }) })
    expect(await changes()).toEqual([])
    expect((await all.planned()).unsaved).toBeNull()
    expect(await all.isUnsaved()).toBe(false)
  })

  it('are for the client’s own coach only, and nothing new can be used before it is saved', async () => {
    const all = await setup()
    const { t, client, clientId, coach } = all
    const { row, c } = await changeAll(all)
    const stranger = await signInAs(t, { role: 'coach' })
    for (const act of [api.savedPlans.save, api.savedPlans.discard, api.savedPlans.seeLost]) {
      await expect(client.as.mutation(act, { clientId })).rejects.toThrow('NOT_ALLOWED')
      await expect(stranger.as.mutation(act, { clientId })).rejects.toThrow('NOT_YOUR_CLIENT')
    }
    expect(await coach.as.query(api.savedPlans.newest, {})).toBeNull()
    for (const { as } of [client, coach]) {
      await expect(as.mutation(api.results.create, { exerciseId: row, date: DAY, sets: [{ amount: 8, kg: 80 }] })).rejects.toThrow('EXERCISE_NOT_FOUND')
    }
    await expect(client.as.mutation(api.trainings.complete, { id: c, step: '1', date: DAY })).rejects.toThrow('TRAINING_NOT_FOUND')
    // What is on its way out can't be changed any more, but the client still does it.
    await expect(coach.as.mutation(api.exercises.update, { id: all.dips, fields: { ...RDL, name: 'Dipy' } })).rejects.toThrow('EXERCISE_NOT_FOUND')
    await client.as.mutation(api.results.create, { exerciseId: all.dips, date: DAY, sets: [{ amount: 8, kg: 80 }] })
  })

  it('are no news when they are the client’s first trainings', async () => {
    const t = setupTest()
    const coach = await signInAs(t, { role: 'coach' })
    const client = await signInAs(t, { role: 'client' })
    const clientId = client.userId
    await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
    await coach.as.mutation(api.trainings.create, { plan: { clientId }, name: 'A' })
    expect((await client.as.query(api.trainings.ofClient, { clientId, ...WEEK }))!.trainings).toEqual([])
    await coach.as.mutation(api.savedPlans.save, { clientId })
    expect((await client.as.query(api.trainings.ofClient, { clientId, ...WEEK }))!.trainings).toHaveLength(1)
    expect(await client.as.query(api.savedPlans.newest, {})).toBeNull()
  })

  it('go with the coach: the next one starts from the plan the client has', async () => {
    const all = await setup()
    await changeAll(all)
    const next = await signInAs(all.t, { role: 'coach' })
    await all.coach.as.mutation(api.coachings.end, { clientId: all.clientId })
    await next.as.mutation(api.invitations.create, {})
    const code = await next.as.query(api.invitations.mine, {})
    await all.client.as.mutation(api.invitations.accept, { code: code! })
    const page = await next.as.query(api.trainings.ofClient, { clientId: all.clientId, ...WEEK })
    expect(page!.unsaved).toBeNull()
    expect(names(page!)).toEqual([['A', 'RDL', 'Dipy'], ['B']])
  })
})

describe('what the client does before the plan is saved', () => {
  it('stays, also in an exercise that is removed', async () => {
    const all = await setup()
    await changeAll(all)
    const { client, t, a, dips } = all
    await client.as.mutation(api.results.create, { exerciseId: dips, date: DAY, sets: [{ amount: 8, kg: 80 }] })
    await client.as.mutation(api.comments.create, { trainingId: a, exerciseId: dips, text: 'Boli' })
    await all.save()
    expect(await t.run((ctx) => ctx.db.query('results').take(9))).toMatchObject([{ exerciseId: dips }])
    expect(await t.run((ctx) => ctx.db.query('comments').take(9))).toMatchObject([{ text: 'Boli' }])
  })

  it('keeps their order of exercises, unless the coach has changed that one', async () => {
    const all = await setup()
    const { coach, client, a, rdl, dips, save } = all
    const order = async () => (await all.seen()).trainings[0]!.exercises.map(({ id }) => id)
    const added = await coach.as.mutation(api.exercises.create, { trainingId: a, fields: RDL })
    await client.as.mutation(api.trainings.reorder, { id: a, order: [dips, rdl] })
    await save()
    expect(await order()).toEqual([dips, rdl, added])

    await coach.as.mutation(api.trainings.reorder, { id: a, order: [added, dips, rdl] })
    await client.as.mutation(api.trainings.reorder, { id: a, order: [rdl, dips, added] })
    expect(await order()).toEqual([rdl, dips, added])
    expect(await all.changes()).toEqual(['changed training A'])
    await save()
    expect(await order()).toEqual([added, dips, rdl])
  })

  it('ends the plan with its unsaved changes, and the coach is told until they have read it', async () => {
    const all = await setup()
    await changeAll(all)
    for (const step of ['1', '2']) for (const id of [all.a, all.b]) await all.complete(id, step)
    expect(await all.seen()).toMatchObject({ current: null, hasLostChanges: false })
    expect(await all.planned()).toMatchObject({ unsaved: null, hasLostChanges: true, cycle: { repeats: 2 } })
    expect(await all.t.run((ctx) => ctx.db.query('trainings').take(9))).toHaveLength(2)
    await all.coach.as.mutation(api.savedPlans.seeLost, { clientId: all.clientId })
    expect((await all.planned()).hasLostChanges).toBe(false)
  })

  it('can make the changed cycle impossible, and then nothing is saved', async () => {
    const all = await setup()
    await all.setCycle(1)
    await all.coach.as.mutation(api.trainings.rename, { id: all.b, name: 'Góra' })
    for (const id of [all.a, all.b]) await all.complete(id)
    await all.complete(all.a, '2')
    await expect(all.save()).rejects.toThrow('STEP_BEGUN')
    expect((await all.seen()).trainings[1]!.name).toBe('B')
    expect(await all.changes()).toEqual(['changed training Góra', 'changed cycle'])
  })
})

describe('saving', () => {
  it('finishes the round when the only training left is removed', async () => {
    const all = await setup()
    await all.complete(all.a)
    await all.coach.as.mutation(api.trainings.remove, { id: all.b })
    expect((await all.seen()).current).toBe('1')
    expect(names(await all.planned())).toHaveLength(2)
    await all.save()
    expect(await all.seen()).toMatchObject({ current: '2', trainings: [{ name: 'A' }] })
  })

  it('fits the trainings to a periodized cycle, and going back takes nothing away', async () => {
    const all = await setup()
    const { coach, plan, planned, changes, save } = all
    const weeks = (...keys: string[]) =>
      coach.as.mutation(api.programs.setCycle, {
        plan, cycle: { kind: 'periodized', mesocycles: [{ name: 'M', goal: '', microcycles: keys.map((key) => ({ key, isLighter: false })) }] },
      })
    await weeks('1', '2', '3')
    await coach.as.mutation(api.trainings.copyPrevious, { plan, step: '2' })
    expect(names(await planned('2'))).toEqual([['A', 'RDL', 'Dipy'], ['B']])
    expect(await changes()).toEqual(['added training A', 'added training B', 'changed cycle'])
    await save()
    expect(names(await all.seen('2'))).toEqual([['A', 'RDL', 'Dipy'], ['B']])

    await weeks('1')
    expect(await changes()).toEqual(['changed cycle'])
    await weeks('1', '2', '3')
    expect((await planned()).unsaved).toBeNull()
    expect(names(await planned('2'))).toHaveLength(2)
    await weeks('1')
    await save()
    expect((await all.seen()).steps).toMatchObject([{ key: '1', trainings: 2 }])
  })

  it('copies a plan as the coach sees it', async () => {
    const all = await setup()
    await changeAll(all)
    const id = await all.coach.as.mutation(api.programs.prepare, { clientId: all.clientId, from: { kind: 'client', clientId: all.clientId } })
    const draft = (await all.coach.as.query(api.programs.prepared, { id }))!
    expect(names(draft)).toEqual([['A', 'RDL', 'Wiosłowanie'], ['Góra'], ['C', 'RDL']])
    expect(draft.cycle).toEqual({ kind: 'simple', repeats: 4 })
    expect(draft.trainings.every(({ mark }) => mark === undefined)).toBe(true)
  })
})
