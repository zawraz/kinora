import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import { MAX_LIFTS, type LiftId, type Max } from './model/maxes'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

type Caller = Awaited<ReturnType<typeof signInAs>>['as']
const DAY = '2026-12-05'
const TRAITS = {
  primary: ['quads' as const],
  secondary: ['glutes' as const],
  equipment: 'barbell' as const,
  mechanic: 'compound' as const,
  force: 'push' as const,
  level: 'beginner' as const,
  category: 'strength' as const,
  instructions: [],
  images: [],
}

async function setup() {
  const t = setupTest()
  const coach = savingAtOnce(t, await signInAs(t, { name: 'Ola Nowak', role: 'coach' }))
  const client = await signInAs(t, { name: 'Marek Lis', role: 'client' })
  const clientId = client.userId
  const coachingId = await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const addToLibrary = (name: string) => t.run((ctx) => ctx.db.insert('library', { ...TRAITS, name, sourceId: name }))
  const squat = await addToLibrary('Squat')
  const bench = await addToLibrary('Bench press')
  const own = await coach.as.mutation(api.ownExercises.create, { fields: { ...TRAITS, name: 'Landmine press', videos: [] } })
  const choose = (exercises: LiftId[], seen: LiftId[] = [], as: Caller = coach.as) =>
    as.mutation(api.maxes.choose, { clientId, how: null, exercises, seen: { how: null, exercises: seen } })
  const save = (date: string, maxes: Max[], as: Caller = client.as, seen: { id: Id<'maxResults'>; maxes: Max[] } | null = null) =>
    as.mutation(api.maxes.save, { clientId, date, maxes, seen })
  const about = (as: Caller = client.as) => as.query(api.maxes.about, { clientId })
  const list = async (as: Caller = client.as) =>
    (await as.query(api.maxes.entries, { clientId, paginationOpts: { numItems: 10, cursor: null } })).page
  return { t, coach, client, clientId, coachingId, addToLibrary, squat, bench, own, choose, save, about, list }
}

/** Puts exercises in a new training of the client's plan. */
async function plan({ coach, clientId }: Pick<Awaited<ReturnType<typeof setup>>, 'coach' | 'clientId'>, exercises: ({ libraryId?: Id<'library'>; name: string } | { ownId: Id<'ownExercises'> })[]) {
  const trainingId = await coach.as.mutation(api.trainings.create, { plan: { clientId }, name: 'A' })
  const ids: Id<'exercises'>[] = []
  for (const exercise of exercises) {
    const asked = { sets: 3, measure: 'reps' as const, target: '', note: '' }
    ids.push(
      await coach.as.mutation(api.exercises.create, { trainingId, fields: 'ownId' in exercise ? { ...asked, ...exercise } : { ...asked, bodyParts: [], ...exercise } }),
    )
  }
  return ids
}

describe('the exercises of the max lifts', () => {
  it('are chosen by the coach, in their order, and only then the client sees the test', async () => {
    const { coach, squat, own, choose, about } = await setup()
    expect(await about()).toBeNull()
    expect(await about(coach.as)).toEqual({ how: null, exercises: [], others: [], points: [] })
    await choose([own, squat])
    const chosen = [
      { id: own, name: 'Landmine press', bodyParts: ['quads', 'glutes'] },
      { id: squat, name: 'Squat', bodyParts: ['quads', 'glutes'] },
    ]
    expect(await about()).toEqual({ how: null, exercises: chosen, others: [], points: [] })
    await choose([squat, own], [own, squat])
    expect((await about(coach.as))!.exercises.map(({ id }) => id)).toEqual([squat, own])
    await choose([], [squat, own])
    expect(await about()).toBeNull()
  })

  it('come with how to do it, which the coach can change', async () => {
    const { coach, clientId, squat, about } = await setup()
    const choose = (how: string | null, seenHow: string | null, seen: LiftId[]) =>
      coach.as.mutation(api.maxes.choose, { clientId, how, exercises: [squat], seen: { how: seenHow, exercises: seen } })
    await choose('  Belt allowed. ', null, [])
    expect((await about())!.how).toBe('Belt allowed.')
    await expect(choose(' ', 'Belt allowed.', [squat])).rejects.toThrow('HOW_MISSING')
    await expect(choose('x'.repeat(501), 'Belt allowed.', [squat])).rejects.toThrow('TOO_LONG')
    // Someone has changed it meanwhile.
    await expect(choose('No belt.', null, [squat])).rejects.toThrow('TEST_CHANGED')
    await choose(null, 'Belt allowed.', [squat])
    expect((await about())!.how).toBeNull()
  })

  it('are real ones the coach can use, each once, and not too many', async () => {
    const { t, coach, client, clientId, squat, own, addToLibrary, choose } = await setup()
    const stranger = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
    const theirs = await stranger.as.mutation(api.ownExercises.create, { fields: { ...TRAITS, name: 'Secret', videos: [] } })
    await expect(choose([theirs])).rejects.toThrow('EXERCISE_NOT_FOUND')
    await expect(choose([squat, squat])).rejects.toThrow('EXERCISE_TWICE')
    const many: LiftId[] = []
    for (let number = 0; number <= MAX_LIFTS; number++) many.push(await addToLibrary(`Exercise ${number}`))
    await expect(choose(many)).rejects.toThrow('TOO_MANY_EXERCISES')
    await choose(many.slice(1))
    await expect(choose([squat], many.slice(1), client.as)).rejects.toThrow('NOT_ALLOWED')
    await expect(choose([squat], many.slice(1), stranger.as)).rejects.toThrow('NOT_YOUR_CLIENT')
    // One that was deleted after it was chosen can stay on the list, but not come to it.
    await choose([own], many.slice(1))
    await coach.as.mutation(api.ownExercises.remove, { id: own })
    await choose([squat, own], [own])
    expect(await coach.as.query(api.maxes.about, { clientId })).toMatchObject({ exercises: [{ id: squat }, { id: own, name: '', missing: 'deleted' }] })
    await choose([squat], [squat, own])
    await expect(choose([squat, own], [squat])).rejects.toThrow('EXERCISE_NOT_FOUND')
  })

  it('are suggested only when they are counted in reps somewhere in the plan', async () => {
    const all = await setup()
    const { t, coach, clientId, squat, bench } = all
    const [timed, both] = await plan(all, [{ libraryId: squat, name: 'Squat' }, { libraryId: bench, name: 'Bench press' }])
    await t.run(async (ctx) => {
      for (const id of [timed!, both!]) await ctx.db.patch('exercises', id, { measure: 'seconds' })
    })
    expect(await coach.as.query(api.maxes.suggested, { clientId })).toEqual([])
    await plan(all, [{ libraryId: bench, name: 'Bench press' }])
    expect((await coach.as.query(api.maxes.suggested, { clientId })).map(({ name }) => name)).toEqual(['Bench press'])
  })

  it('are suggested from the plan, once each, without those typed for one training', async () => {
    const all = await setup()
    const { t, coach, client, clientId, squat, bench, own } = all
    const suggested = (as: Caller) => as.query(api.maxes.suggested, { clientId })
    expect(await suggested(coach.as)).toEqual([])
    await plan(all, [{ libraryId: squat, name: 'Squat' }, { name: 'Typed in' }, { ownId: own }])
    await plan(all, [{ libraryId: bench, name: 'Bench press' }, { libraryId: squat, name: 'Squat' }])
    expect(await suggested(coach.as)).toEqual([
      { id: squat, name: 'Squat' },
      { id: own, name: 'Landmine press' },
      { id: bench, name: 'Bench press' },
    ])
    expect(await suggested(client.as)).toEqual([])
    expect(await suggested((savingAtOnce(t, await signInAs(t, { role: 'coach' }))).as)).toEqual([])
    await coach.as.mutation(api.ownExercises.remove, { id: own })
    expect((await suggested(coach.as)).map(({ name }) => name)).toEqual(['Squat', 'Bench press'])
  })
})

describe('max lifts', () => {
  it('are one entry a day with only what was tested, by whoever enters them', async () => {
    const { t, coach, client, clientId, squat, bench, choose, save, about, list } = await setup()
    await choose([squat, bench])
    await save('2026-12-19', [{ exercise: squat, kg: 122.5 }])
    const id = await save('2026-10-24', [{ exercise: squat, kg: 117.5 }, { exercise: bench, kg: 90 }], coach.as)
    for (const { as } of [coach, client]) {
      expect((await about(as))!.points).toEqual([
        { day: '2026-10-24', maxes: [{ exercise: squat, kg: 117.5 }, { exercise: bench, kg: 90 }] },
        { day: '2026-12-19', maxes: [{ exercise: squat, kg: 122.5 }] },
      ])
      expect((await list(as)).map(({ date }) => date)).toEqual(['2026-12-19', '2026-10-24'])
      expect(await as.query(api.maxes.byId, { id })).toMatchObject({ date: '2026-10-24', maxes: [{ kg: 117.5 }, { kg: 90 }] })
      expect(await as.query(api.maxes.onDay, { clientId, date: '2026-10-24' })).toMatchObject({ id })
      expect(await as.query(api.maxes.onDay, { clientId, date: DAY })).toBeNull()
      expect(await as.query(api.tests.lastDay, { clientId })).toBe('2026-12-19')
    }
    expect(await t.run((ctx) => ctx.db.get('maxResults', id))).toMatchObject({ authorId: coach.userId })
  })

  it('must be able to be true', async () => {
    const { squat, bench, choose, save } = await setup()
    await choose([squat])
    for (const kg of [0, -20, 0.25, 100.3, 1000.5, NaN, Infinity]) {
      await expect(save(DAY, [{ exercise: squat, kg }])).rejects.toThrow('INVALID_MAX')
    }
    await expect(save(DAY, [{ exercise: squat, kg: 100 }, { exercise: squat, kg: 110 }])).rejects.toThrow('EXERCISE_TWICE')
    await expect(save(DAY, [])).rejects.toThrow('MAXES_EMPTY')
    // The coach may take one off while the client is entering it.
    await expect(save(DAY, [{ exercise: bench, kg: 90 }])).rejects.toThrow('EXERCISES_CHANGED')
    for (const date of ['0026-12-05', '2026-13-01', '2999-01-01']) {
      await expect(save(date, [{ exercise: squat, kg: 100 }])).rejects.toThrow('INVALID_DATE')
    }
    await save(DAY, [{ exercise: squat, kg: 0.5 }])
    await save('2026-12-06', [{ exercise: squat, kg: 1000 }])
  })

  it('take the place of a day’s only when those were seen, and leave what isn’t entered any more', async () => {
    const { t, coach, squat, bench, own, choose, save, list } = await setup()
    await choose([squat, bench, own])
    const old = [{ exercise: squat, kg: 100 }, { exercise: bench, kg: 80 }, { exercise: own, kg: 40 }]
    const id = await save(DAY, old)
    const better = [{ exercise: squat, kg: 105 }]
    await expect(save(DAY, better, coach.as)).rejects.toThrow('DAY_TAKEN')
    await expect(save(DAY, better, coach.as, { id, maxes: old.slice(1) })).rejects.toThrow('DAY_TAKEN')
    // The bench is off the list and the own one is deleted: nobody was asked for either.
    await choose([squat, own], [squat, bench, own])
    await coach.as.mutation(api.ownExercises.remove, { id: own })
    expect(await save(DAY, better, coach.as, { id, maxes: old.toReversed() })).toBe(id)
    expect((await list())[0]!.maxes).toEqual([...better, ...old.slice(1)])
    expect(await t.run((ctx) => ctx.db.get('maxResults', id))).toMatchObject({ authorId: coach.userId })
    await expect(save('2026-12-06', [{ exercise: own, kg: 40 }])).rejects.toThrow('EXERCISES_CHANGED')
  })

  it('are corrected and deleted by both, unless they changed meanwhile or the day is taken', async () => {
    const { t, coach, client, squat, bench, choose, save, list } = await setup()
    await choose([squat])
    const maxes = [{ exercise: squat, kg: 100 }]
    const id = await save(DAY, maxes)
    await save('2026-12-07', maxes)
    const update = (as: Caller, change: { date?: string; maxes?: Max[]; seen?: { date: string; maxes: Max[] } }) =>
      as.mutation(api.maxes.update, { id, seen: { date: DAY, maxes }, ...change })
    await expect(update(client.as, { date: '2026-12-07' })).rejects.toThrow('DAY_TAKEN')
    await expect(update(client.as, { maxes: [] })).rejects.toThrow('MAXES_EMPTY')
    await expect(update(client.as, { maxes: [{ exercise: bench, kg: 80 }] })).rejects.toThrow('EXERCISES_CHANGED')
    // What was forgotten can be added, and what is off the list by now stays correctable.
    await choose([bench], [squat])
    const corrected = [{ exercise: squat, kg: 102.5 }, { exercise: bench, kg: 80 }]
    await update(coach.as, { maxes: corrected })
    await expect(update(client.as, { date: '2026-12-08' })).rejects.toThrow('RESULT_CHANGED')
    await update(client.as, { date: '2026-12-08', seen: { date: DAY, maxes: corrected } })
    expect((await list()).map(({ date, maxes }) => ({ date, maxes }))[0]).toEqual({ date: '2026-12-08', maxes: corrected })
    expect(await t.run((ctx) => ctx.db.get('maxResults', id))).toMatchObject({ authorId: client.userId })
    expect(await coach.as.mutation(api.maxes.remove, { id })).toBe(true)
    expect(await list()).toHaveLength(1)
    expect(await client.as.mutation(api.maxes.remove, { id })).toBe(false)
    await expect(update(client.as, {})).rejects.toThrow('RESULT_NOT_FOUND')
  })

  it('stay when their exercise is taken off, changes its name, is deleted, or its coach leaves', async () => {
    const { t, coach, clientId, coachingId, squat, bench, own, choose, save, about } = await setup()
    await choose([squat, bench, own])
    await save('2026-12-01', [{ exercise: squat, kg: 100 }, { exercise: own, kg: 40 }])
    await save(DAY, [{ exercise: bench, kg: 80 }])
    await coach.as.mutation(api.ownExercises.update, { id: own, fields: { ...TRAITS, name: 'T-bar press', videos: [] } })
    await choose([squat], [squat, bench, own])
    // The one tested last comes first.
    expect(await about()).toMatchObject({ exercises: [{ id: squat }], others: [{ id: bench, name: 'Bench press' }, { id: own, name: 'T-bar press' }] })
    const next = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
    await t.run(async (ctx) => {
      await ctx.db.patch('coachings', coachingId, { endedAt: 1 })
      await ctx.db.insert('coachings', { coachId: next.userId, clientId })
    })
    expect((await about(next.as))!.others[1]).toEqual({ id: own, name: '', bodyParts: [], missing: 'private' })
    await coach.as.mutation(api.ownExercises.remove, { id: own })
    expect((await about())!.others[1]).toEqual({ id: own, name: '', bodyParts: [], missing: 'deleted' })
    expect((await about())!.points).toHaveLength(2)
  })

  it('are nobody else’s: not a stranger’s, another client’s nor a former coach’s', async () => {
    const { t, coach, client, clientId, coachingId, squat, choose, save, about, list } = await setup()
    await choose([squat])
    const maxes = [{ exercise: squat, kg: 100 }]
    const id = await save(DAY, maxes)
    const stranger = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
    const other = await signInAs(t, { role: 'client' })
    await t.run((ctx) => ctx.db.patch('coachings', coachingId, { endedAt: 1 }))
    for (const { as } of [stranger, other, coach]) {
      expect(await about(as)).toBeNull()
      expect(await list(as)).toEqual([])
      expect(await as.query(api.maxes.onDay, { clientId, date: DAY })).toBeNull()
      expect(await as.query(api.maxes.byId, { id })).toBeNull()
      expect(await as.query(api.maxes.suggested, { clientId })).toEqual([])
      expect(await as.query(api.maxes.heaviest, { clientId })).toEqual([])
      await expect(save('2026-12-06', maxes, as)).rejects.toThrow('NOT_YOUR_CLIENT')
      await expect(choose([], [squat], as)).rejects.toThrow('NOT_YOUR_CLIENT')
      await expect(as.mutation(api.maxes.update, { id, date: '2026-12-06', seen: { date: DAY, maxes } })).rejects.toThrow('RESULT_NOT_FOUND')
      expect(await as.mutation(api.maxes.remove, { id })).toBe(false)
    }
    expect(await list(client.as)).toHaveLength(1)
  })
})

describe('the heaviest weight from trainings', () => {
  it('is of the same exercise in all plans, a whole mark, and never one that helped', async () => {
    const all = await setup()
    const { t, client, clientId, squat, bench, own, choose } = all
    await choose([squat, own, bench])
    const [first, typed, ofOwn, ofBench] = await plan(all, [{ libraryId: squat, name: 'Squat' }, { name: 'Squat' }, { ownId: own }, { libraryId: bench, name: 'Bench press' }])
    const [second] = await plan(all, [{ libraryId: squat, name: 'Squat' }])
    const done = (exerciseId: Id<'exercises'>, ...kg: (number | null)[]) =>
      client.as.mutation(api.results.create, { exerciseId, date: DAY, sets: kg.map((each) => ({ amount: 5, kg: each })) })
    await done(first!, 80, 92.3, null)
    await done(second!, 90)
    await done(typed!, 200)
    await done(ofOwn!, 30)
    await done(ofBench!, -20, null)
    // An ended plan counts too.
    await t.run((ctx) => ctx.db.patch('exercises', first!, { endedAt: 1 }))
    expect(await client.as.query(api.maxes.heaviest, { clientId })).toEqual([
      { exercise: squat, kg: 92.5 },
      { exercise: own, kg: 30 },
    ])
  })

  it('is found also when it was long ago in a plan with a copy for every week', async () => {
    const all = await setup()
    const { t, client, clientId, squat, choose } = all
    await choose([squat])
    const [first] = await plan(all, [{ libraryId: squat, name: 'Squat' }])
    await client.as.mutation(api.results.create, { exerciseId: first!, date: '2025-12-05', sets: [{ amount: 1, kg: 140 }] })
    await t.run(async (ctx) => {
      const { _id, _creationTime, ...copy } = (await ctx.db.get('exercises', first!))!
      for (let week = 0; week < 1100; week++) {
        const exerciseId = await ctx.db.insert('exercises', { ...copy, lineId: _id })
        await ctx.db.insert('results', { clientId, exerciseId, lineId: _id, date: DAY, sets: [{ amount: 5, kg: 100 }] })
      }
    })
    expect(await client.as.query(api.maxes.heaviest, { clientId })).toEqual([{ exercise: squat, kg: 140 }])
  })

  it('is of the same exercise in the copies the coach makes for the next weeks and plans', async () => {
    const all = await setup()
    const { t, coach, clientId, squat, own } = all
    await plan(all, [{ libraryId: squat, name: 'Squat' }, { ownId: own }])
    await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'client', clientId } })
    const exercises = await t.run((ctx) => ctx.db.query('exercises').collect())
    const whatOf = (exercise: (typeof exercises)[number]) => ('ownId' in exercise ? exercise.ownId : exercise.libraryId)
    const copies = exercises.filter(({ lineId }) => lineId)
    expect(copies.map(whatOf)).toEqual([squat, own])
    for (const copy of copies) expect(whatOf(exercises.find(({ _id }) => _id === copy.lineId)!)).toBe(whatOf(copy))
  })
})
