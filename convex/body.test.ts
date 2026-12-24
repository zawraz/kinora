import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import type { OwnFields } from './model/ownExercises'
import type { ExerciseFields } from './model/trainings'
import { setupTest, signInAs } from './test.setup'

type Time = 'week' | 'lastWeek' | 'cycle'

/** A Monday. */
const WEEK = '2026-12-14'
const fields = (name: string, bodyParts: ExerciseFields['bodyParts']): ExerciseFields => ({
  name, sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts,
})
const OWN: OwnFields = {
  name: 'Mostek', primary: ['glutes'], secondary: ['abs'], equipment: 'barbell', mechanic: 'compound', force: 'push',
  level: 'beginner', category: 'strength', instructions: [], images: [], videos: [],
}
const sets = (count: number) => Array(count).fill({ amount: 8, kg: 60 })

/** A client whose plan has two trainings: A with an RDL and dips, and B with an RDL of its own. */
async function setup() {
  const t = setupTest()
  const coach = await signInAs(t, { name: 'Ola', role: 'coach' })
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  const clientId = client.userId
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const training = (name: string) => coach.as.mutation(api.trainings.create, { plan: { clientId }, name })
  const exercise = (trainingId: Id<'trainings'>, name: string, parts: ExerciseFields['bodyParts']) =>
    coach.as.mutation(api.exercises.create, { trainingId, fields: fields(name, parts) })
  const a = await training('A')
  const b = await training('B')
  const rdl = await exercise(a, 'RDL', ['hamstrings', 'glutes'])
  const dips = await exercise(a, 'Dipy', ['chest'])
  const rdlB = await exercise(b, 'RDL', ['hamstrings'])
  const did = (exerciseId: Id<'exercises'>, date: string, count: number) =>
    client.as.mutation(api.results.create, { exerciseId, date, sets: sets(count) })
  const ask = async (time: Time, weekStart = WEEK) => (await coach.as.query(api.body.sets, { clientId, weekStart, time }))!
  const partOf = async (time: Time, part: string) => (await ask(time)).bodyParts!.find((each) => each.part === part)!
  const mapToday = async () =>
    (await coach.as.query(api.trainings.ofClient, { clientId, weekStart: WEEK }))!.week.bodyParts
  return { t, coach, client, clientId, a, b, rdl, dips, rdlB, exercise, did, ask, partOf, mapToday }
}

describe('the sets of each body part', () => {
  it('of this week are those of the map, each with its exercises, their trainings and the week before', async () => {
    const { did, rdl, rdlB, dips, ask, partOf, mapToday } = await setup()
    for (const [id, date, count] of [
      [rdl, '2026-12-13', 2], [rdl, '2026-12-14', 3], [rdlB, '2026-12-16', 4], [rdl, '2026-12-20', 2], [dips, '2026-12-21', 5],
    ] as const) await did(id, date, count)

    const { name, time, bodyParts } = await ask('week')
    expect({ name, time }).toEqual({ name: 'Marek', time: 'week' })
    expect(bodyParts!.map(({ part, sets }) => ({ part, sets }))).toEqual(await mapToday())
    expect(await partOf('week', 'hamstrings')).toEqual({
      part: 'hamstrings',
      sets: 9,
      before: 2,
      exercises: [{ name: 'RDL', training: 'A', sets: 5 }, { name: 'RDL', training: 'B', sets: 4 }],
    })
    // One with nothing done is there too.
    expect(bodyParts).toHaveLength(17)
    expect(await partOf('week', 'chest')).toEqual({ part: 'chest', sets: 0, before: 0, exercises: [] })
    expect(await partOf('lastWeek', 'hamstrings')).toMatchObject({ sets: 2, before: 0 })
  })

  it('have the exercises with the most sets first, and always add up to the number', async () => {
    const { a, exercise, did, rdl, rdlB, ask, partOf } = await setup()
    await did(rdl, WEEK, 1)
    await did(rdlB, WEEK, 6)
    await did(await exercise(a, 'Hip thrust', ['glutes', 'hamstrings']), WEEK, 3)
    expect((await partOf('week', 'hamstrings')).exercises.map(({ sets }) => sets)).toEqual([6, 3, 1])
    for (const { sets, exercises } of (await ask('week')).bodyParts!) {
      expect(exercises.reduce((sum, each) => sum + each.sets, 0)).toBe(sets)
    }
  })

  it('still count what has left the plan', async () => {
    const { coach, a, rdl, did, partOf } = await setup()
    await did(rdl, WEEK, 3)
    await coach.as.mutation(api.trainings.remove, { id: a })
    expect(await partOf('week', 'glutes')).toMatchObject({ sets: 3, exercises: [{ name: 'RDL', training: 'A', sets: 3 }] })
  })

  it('count a coach’s own exercise also once its name can’t be shown', async () => {
    const { t, coach, client, clientId, a, did, partOf } = await setup()
    const ownId = await coach.as.mutation(api.ownExercises.create, { fields: OWN })
    const own = await coach.as.mutation(api.exercises.create, {
      trainingId: a,
      fields: { ownId, sets: 3, measure: 'reps', target: '', note: '' },
    })
    await did(own, WEEK, 3)
    expect((await partOf('week', 'abs')).exercises).toEqual([{ name: 'Mostek', training: 'A', sets: 3 }])

    // The client is with another coach now, who doesn't learn it, and neither does the client any more.
    const next = await signInAs(t, { role: 'coach' })
    await t.run(async (ctx) => {
      const coaching = await ctx.db.query('coachings').unique()
      await ctx.db.patch('coachings', coaching!._id, { coachId: next.userId })
    })
    for (const { as } of [next, client]) {
      const { bodyParts } = (await as.query(api.body.sets, { clientId, weekStart: WEEK, time: 'week' }))!
      expect(bodyParts!.find(({ part }) => part === 'abs')).toMatchObject({
        sets: 3,
        exercises: [{ name: '', missing: 'private', training: 'A', sets: 3 }],
      })
    }
  })
})

describe('the whole cycle', () => {
  it('is everything done in the plan followed now, with nothing to compare it with', async () => {
    const { coach, client, clientId, a, b, rdl, did, ask, partOf } = await setup()
    await did(rdl, '2026-10-01', 3)
    await did(rdl, '2026-12-07', 2)
    expect(await partOf('cycle', 'glutes')).toMatchObject({ sets: 5, before: null })

    for (const id of [a, b]) await client.as.mutation(api.trainings.complete, { id, step: '1', date: '2026-12-07' })
    const next = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'client', clientId } })
    await coach.as.mutation(api.programs.confirm, { id: next, start: 'now', today: '2026-12-07' })
    // The last training of the plan before was on the day this one started, and stays out of it.
    expect(await partOf('cycle', 'glutes')).toMatchObject({ sets: 0, exercises: [] })
    const page = await coach.as.query(api.trainings.ofClient, { clientId, weekStart: WEEK })
    await did(page!.trainings[0]!.exercises[0]!.id, '2026-12-07', 4)
    expect(await partOf('cycle', 'glutes')).toMatchObject({ sets: 4 })
    expect((await ask('lastWeek')).bodyParts!.find(({ part }) => part === 'glutes')).toMatchObject({ sets: 6 })
  })

  it('puts the copies of an exercise in each week of a periodized plan together', async () => {
    const { coach, clientId, did, partOf } = await setup()
    const mesocycle = { name: 'Baza', goal: '', microcycles: ['1', '2'].map((key) => ({ key, isLighter: false })) }
    await coach.as.mutation(api.programs.setCycle, {
      plan: { clientId },
      cycle: { kind: 'periodized', mesocycles: [mesocycle] },
    })
    await coach.as.mutation(api.trainings.copyPrevious, { plan: { clientId }, step: '2' })
    const rdlIn = async (step: string) => {
      const page = await coach.as.query(api.trainings.ofClient, { clientId, weekStart: WEEK, step })
      return page!.trainings[0]!.exercises[0]!.id
    }
    expect(await rdlIn('2')).not.toBe(await rdlIn('1'))
    await did(await rdlIn('1'), '2026-12-07', 3)
    await did(await rdlIn('2'), '2026-12-14', 4)
    expect(await partOf('cycle', 'glutes')).toMatchObject({ sets: 7, exercises: [{ name: 'RDL', training: 'A', sets: 7 }] })
  })

  it('isn’t there without a plan, and is for one from before there were programs', async () => {
    const t = setupTest()
    const client = await signInAs(t, { name: 'Ewa', role: 'client' })
    const ask = () => client.as.query(api.body.sets, { clientId: client.userId, weekStart: WEEK, time: 'cycle' })
    // Asked for all the same, as when the plan has just gone, it is this week.
    expect(await ask()).toMatchObject({ hasCycle: false, time: 'week' })
    await t.run(async (ctx) => {
      const trainingId = await ctx.db.insert('trainings', { clientId: client.userId, name: 'A', color: 'a' })
      const exerciseId = await ctx.db.insert('exercises', { ...fields('RDL', ['glutes']), trainingId })
      await ctx.db.insert('results', { clientId: client.userId, exerciseId, date: '2026-01-05', sets: sets(2) })
    })
    const answer = await ask()
    expect(answer).toMatchObject({ hasCycle: true, time: 'cycle' })
    expect(answer!.bodyParts!.find(({ part }) => part === 'glutes')).toMatchObject({ sets: 2 })
  })

  it('has a true number for a year of trainings, and none rather than a wrong one past what can be read', async () => {
    const { t, clientId, rdl, partOf, ask } = await setup()
    const add = (count: number) =>
      t.run(async (ctx) => {
        for (let i = 0; i < count; i++) await ctx.db.insert('results', { clientId, exerciseId: rdl, date: '2026-12-01', sets: sets(1) })
      })
    await add(6000)
    expect(await partOf('cycle', 'glutes')).toMatchObject({ sets: 6000 })
    await add(14_001)
    expect(await ask('cycle')).toMatchObject({ time: 'cycle', bodyParts: null })
  })
})

it('is open to the client and their current coach only', async () => {
  const { t, coach, client, clientId } = await setup()
  const args = { clientId: clientId as string, weekStart: WEEK, time: 'week' as const }
  expect(await client.as.query(api.body.sets, args)).toMatchObject({ name: 'Marek' })
  expect(await coach.as.query(api.body.sets, args)).toMatchObject({ name: 'Marek' })
  const stranger = await signInAs(t, { role: 'coach' })
  const other = await signInAs(t, { role: 'client' })
  for (const who of [stranger.as, other.as, t]) expect(await who.query(api.body.sets, args)).toBeNull()
  expect(await coach.as.query(api.body.sets, { ...args, clientId: 'nope' })).toBeNull()
  await expect(coach.as.query(api.body.sets, { ...args, weekStart: 'x' })).rejects.toThrow('INVALID_DATE')
  await t.run(async (ctx) => {
    const coaching = await ctx.db.query('coachings').unique()
    await ctx.db.patch('coachings', coaching!._id, { endedAt: 1 })
  })
  expect(await coach.as.query(api.body.sets, args)).toBeNull()
  expect(await client.as.query(api.body.sets, args)).not.toBeNull()
})
