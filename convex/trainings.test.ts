import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { ExerciseFields, SentSet } from './model/trainings'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

type Backend = ReturnType<typeof setupTest>

const RDL: ExerciseFields = {
  name: 'RDL',
  sets: 3,
  measure: 'reps',
  target: '6–8',
  note: '',
  bodyParts: ['hamstrings', 'glutes'],
}
const WEEK = '2026-12-14'

/** A coach with one client, and a way to read that client's page. */
async function setupClient(t: Backend) {
  const coach = savingAtOnce(t, await signInAs(t, { name: 'Ola', role: 'coach' }))
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId: client.userId }))
  const page = () => coach.as.query(api.trainings.ofClient, { clientId: client.userId })
  return { coach, client, clientId: client.userId, page }
}

/** The same, with one training of one exercise. */
async function setupExercise(t: Backend) {
  const setup = await setupClient(t)
  const trainingId = await setup.coach.as.mutation(api.trainings.create, { plan: { clientId: setup.clientId }, name: 'A' })
  const exerciseId = await setup.coach.as.mutation(api.exercises.create, { trainingId, fields: RDL })
  return { ...setup, trainingId, exerciseId }
}

describe('a client’s page', () => {
  it('starts empty, and collects trainings, exercises and results', async () => {
    const t = setupTest()
    const { coach, clientId, page } = await setupClient(t)
    expect(await page()).toMatchObject({ id: clientId, name: 'Marek', trainings: [], week: { sets: 0 } })

    const trainingId = await coach.as.mutation(api.trainings.create, { plan: { clientId }, name: '  Trening A ' })
    await coach.as.mutation(api.trainings.create, { plan: { clientId }, name: 'Trening B' })
    const exerciseId = await coach.as.mutation(api.exercises.create, { trainingId, fields: RDL })
    // Entered out of order, shown by date.
    await coach.as.mutation(api.results.create, { exerciseId, date: '2026-12-15', sets: [{ amount: 8, kg: 80 }] })
    await coach.as.mutation(api.results.create, { exerciseId, date: '2026-12-01', sets: [{ amount: 6, kg: -50 }] })

    const trainings = (await page())!.trainings
    expect(trainings.map(({ name, color }) => [name, color])).toEqual([
      ['Trening A', 'a'],
      ['Trening B', 'b'],
    ])
    expect(trainings[0]!.exercises).toHaveLength(1)
    expect(trainings[0]!.exercises[0]).toMatchObject({ ...RDL, id: exerciseId })
    expect(trainings[0]!.exercises[0]!.results.map(({ date, sets }) => [date, sets[0]!.kg])).toEqual([
      ['2026-12-01', -50],
      ['2026-12-15', 80],
    ])
  })

  it('counts the sets of the whole cycle, however many weeks it takes, for each body part', async () => {
    const t = setupTest()
    const { coach, exerciseId, page } = await setupExercise(t)
    const set = { amount: 8, kg: null }
    for (const [date, count] of [['2026-12-13', 1], ['2026-12-14', 3], ['2026-12-20', 2], ['2026-12-21', 4]] as const) {
      await coach.as.mutation(api.results.create, { exerciseId, date, sets: Array(count).fill(set) })
    }
    const parts = async () => (await page())!.week.bodyParts.filter(({ sets }) => sets > 0)
    expect((await page())!.week.sets).toBe(10)
    expect(await parts()).toEqual([
      { part: 'glutes', sets: 10 },
      { part: 'hamstrings', sets: 10 },
    ])
    // Work done stays on the map after the exercise leaves the plan.
    await coach.as.mutation(api.exercises.remove, { id: exerciseId })
    expect((await page())!.trainings[0]!.exercises).toEqual([])
    expect(await parts()).toHaveLength(2)
  })

  it('shows exercises saved with the old muscle groups under the new ones', async () => {
    const t = setupTest()
    const { coach, exerciseId, page } = await setupExercise(t)
    await t.run((ctx) => ctx.db.patch('exercises', exerciseId, { bodyParts: ['back', 'obliques', 'abs'] }))
    await coach.as.mutation(api.results.create, { exerciseId, date: WEEK, sets: [{ amount: 8, kg: null }] })
    const { trainings, week } = (await page())!
    expect(trainings[0]!.exercises[0]!.bodyParts).toEqual(['lats', 'middleBack', 'abs'])
    expect(week.bodyParts.filter(({ sets }) => sets > 0)).toEqual([
      { part: 'abs', sets: 1 },
      { part: 'lats', sets: 1 },
      { part: 'middleBack', sets: 1 },
    ])
  })

  it('opens for the client and their current coach only', async () => {
    const t = setupTest()
    const { client, clientId, page } = await setupClient(t)
    const other = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
    const args = { clientId, weekStart: WEEK }
    expect(await other.as.query(api.trainings.ofClient, args)).toBeNull()
    expect(await client.as.query(api.trainings.ofClient, args)).toMatchObject({ id: clientId, viewer: 'client' })
    const stranger = await signInAs(t, { role: 'client' })
    expect(await stranger.as.query(api.trainings.ofClient, args)).toBeNull()
    expect(await t.query(api.trainings.ofClient, args)).toBeNull()
    expect(await other.as.query(api.trainings.ofClient, { ...args, clientId: 'nope' })).toBeNull()

    await t.run(async (ctx) => {
      const coaching = await ctx.db.query('coachings').unique()
      await ctx.db.patch('coachings', coaching!._id, { endedAt: 1 })
    })
    expect(await page()).toBeNull()
    expect(await client.as.query(api.trainings.ofClient, args)).not.toBeNull()
  })
})

describe('what is done in a round', () => {
  it('has the sets of the cycle shown on the map, not of the calendar week', async () => {
    const { client, clientId, trainingId, exerciseId, coach } = await setupExercise(setupTest())
    await coach.as.mutation(api.programs.setCycle, { plan: { clientId }, cycle: { kind: 'simple', repeats: 3 } })
    const setsIn = async (step?: string) => (await coach.as.query(api.trainings.ofClient, { clientId, step }))!.week.sets
    const did = (date: string, count: number) =>
      client.as.mutation(api.results.create, { exerciseId, date, sets: Array(count).fill({ amount: 8, kg: 60 }) })
    await did('2026-12-07', 2)
    await did('2026-12-15', 3)
    await client.as.mutation(api.trainings.complete, { id: trainingId, step: '1', date: '2026-12-15' })
    expect(await setsIn()).toBe(0)
    // Two cycles in one week, on one day even.
    await did('2026-12-15', 4)
    expect([await setsIn(), await setsIn('1'), await setsIn('2'), await setsIn('3')]).toEqual([4, 5, 4, 0])
  })

  it('counts only results of the round shown, also when the next round starts the same day', async () => {
    const t = setupTest()
    const { client, clientId, trainingId, exerciseId, coach } = await setupExercise(t)
    await coach.as.mutation(api.programs.setCycle, { plan: { clientId }, cycle: { kind: 'simple', repeats: 3 } })
    const doneIn = async (step?: string) =>
      (await coach.as.query(api.trainings.ofClient, { clientId, weekStart: WEEK, step }))!.trainings[0]!.exercises[0]!.done
    const sets = (amount: number) => [{ amount, kg: 60 }]

    expect(await doneIn()).toBeNull()
    await client.as.mutation(api.results.create, { exerciseId, date: '2026-12-15', sets: sets(8) })
    expect(await doneIn()).toMatchObject({ date: '2026-12-15', sets: sets(8) })
    await client.as.mutation(api.trainings.complete, { id: trainingId, step: '1', date: '2026-12-15' })

    // Round 2 starts in the same week, on the same day even: nothing of it is done yet.
    expect(await doneIn()).toBeNull()
    expect(await doneIn('1')).toMatchObject({ sets: sets(8) })
    await client.as.mutation(api.results.create, { exerciseId, date: '2026-12-15', sets: sets(6) })
    expect(await doneIn()).toMatchObject({ sets: sets(6) })
    await client.as.mutation(api.trainings.complete, { id: trainingId, step: '2', date: '2026-12-16' })

    expect(await doneIn()).toBeNull()
    expect(await doneIn('2')).toMatchObject({ sets: sets(6) })
    expect(await doneIn('1')).toMatchObject({ sets: sets(8) })
    // A result entered later for a day of round 1 still belongs to it.
    await client.as.mutation(api.results.create, { exerciseId, date: '2026-12-14', sets: sets(5) })
    expect(await doneIn()).toBeNull()
    expect(await doneIn('1')).toMatchObject({ sets: sets(8) })
  })
})

describe('changing the plan', () => {
  it('renames and removes trainings, and changes exercises', async () => {
    const t = setupTest()
    const { coach, trainingId, exerciseId, page } = await setupExercise(t)
    await coach.as.mutation(api.trainings.rename, { id: trainingId, name: 'Nogi' })
    // What the exercise is stays, whatever is sent: only what the coach asks for in it changes.
    await coach.as.mutation(api.exercises.update, {
      id: exerciseId,
      fields: { ...RDL, sets: 4, name: 'SDL', bodyParts: ['glutes'] },
    })
    expect((await page())!.trainings[0]).toMatchObject({
      name: 'Nogi',
      exercises: [{ sets: 4, name: 'RDL', bodyParts: ['hamstrings', 'glutes'] }],
    })

    await coach.as.mutation(api.trainings.remove, { id: trainingId })
    expect((await page())!.trainings).toEqual([])
    await expect(coach.as.mutation(api.trainings.rename, { id: trainingId, name: 'X' })).rejects.toThrow('TRAINING_NOT_FOUND')
    await expect(coach.as.mutation(api.exercises.update, { id: exerciseId, fields: RDL })).rejects.toThrow('TRAINING_NOT_FOUND')
  })

  it('changes and deletes results', async () => {
    const t = setupTest()
    const { coach, exerciseId, page } = await setupExercise(t)
    const id = await coach.as.mutation(api.results.create, { exerciseId, date: WEEK, sets: [{ amount: 8, kg: 80 }] })
    await coach.as.mutation(api.results.update, { id, date: '2026-12-16', sets: [{ amount: 9, kg: 82.5 }] })
    const results = async () => (await page())!.trainings[0]!.exercises[0]!.results
    expect(await results()).toEqual([{ id, date: '2026-12-16', sets: [{ amount: 9, kg: 82.5 }] }])
    await coach.as.mutation(api.results.remove, { id })
    expect(await results()).toEqual([])
    await expect(coach.as.mutation(api.results.remove, { id })).rejects.toThrow('RESULT_NOT_FOUND')
  })

  it('is closed to everyone but the client and their coach', async () => {
    const t = setupTest()
    const { coach, clientId, trainingId, exerciseId, page } = await setupExercise(t)
    const resultId = await coach.as.mutation(api.results.create, { exerciseId, date: WEEK, sets: [{ amount: 8, kg: 80 }] })
    const before = await page()
    const other = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
    const stranger = await signInAs(t, { role: 'client' })
    const sets = [{ amount: 1, kg: null }]
    for (const who of [other.as, stranger.as, t]) {
      await expect(who.mutation(api.trainings.create, { plan: { clientId }, name: 'X' })).rejects.toThrow('NOT_YOUR_CLIENT')
      const attempts = [
        who.mutation(api.trainings.rename, { id: trainingId, name: 'X' }),
        who.mutation(api.trainings.remove, { id: trainingId }),
        who.mutation(api.exercises.create, { trainingId, fields: RDL }),
        who.mutation(api.exercises.update, { id: exerciseId, fields: RDL }),
        who.mutation(api.exercises.remove, { id: exerciseId }),
        who.mutation(api.results.create, { exerciseId, date: WEEK, sets }),
        who.mutation(api.results.update, { id: resultId, date: WEEK, sets }),
        who.mutation(api.results.remove, { id: resultId }),
      ]
      for (const attempt of attempts) await expect(attempt).rejects.toThrow('_NOT_FOUND')
    }
    expect(await page()).toEqual(before)
  })

  it('lets the client enter, change and delete results, but not change the plan', async () => {
    const t = setupTest()
    const { coach, client, clientId, trainingId, exerciseId, page } = await setupExercise(t)
    const sets = [{ amount: 8, kg: 80 }]
    const byCoach = await coach.as.mutation(api.results.create, { exerciseId, date: WEEK, sets })
    const own = await client.as.mutation(api.results.create, { exerciseId, date: WEEK, sets })
    await client.as.mutation(api.results.update, { id: byCoach, date: WEEK, sets: [...sets, ...sets] })
    expect((await page())!.week.sets).toBe(3)
    await client.as.mutation(api.results.remove, { id: own })
    const before = await page()
    expect(before!.trainings[0]!.exercises[0]!.results.map(({ id }) => id)).toEqual([byCoach])

    const attempts = [
      client.as.mutation(api.trainings.create, { plan: { clientId }, name: 'X' }),
      client.as.mutation(api.trainings.rename, { id: trainingId, name: 'X' }),
      client.as.mutation(api.trainings.remove, { id: trainingId }),
      client.as.mutation(api.exercises.create, { trainingId, fields: RDL }),
      client.as.mutation(api.exercises.update, { id: exerciseId, fields: RDL }),
      client.as.mutation(api.exercises.remove, { id: exerciseId }),
    ]
    for (const attempt of attempts) await expect(attempt).rejects.toThrow('NOT_ALLOWED')
    expect(await page()).toEqual(before)
  })

  it('keeps the coach’s weight for an exercise, which may be left out', async () => {
    const t = setupTest()
    const { coach, exerciseId, page } = await setupExercise(t)
    expect((await page())!.trainings[0]!.exercises[0]!.weight).toBeUndefined()
    await coach.as.mutation(api.exercises.update, { id: exerciseId, fields: { ...RDL, weight: ' 60–70 ' } })
    expect((await page())!.trainings[0]!.exercises[0]!.weight).toBe('60–70')
    const tooLong = { ...RDL, weight: '6'.repeat(41) }
    await expect(coach.as.mutation(api.exercises.update, { id: exerciseId, fields: tooLong })).rejects.toThrow('TOO_LONG')
  })

  it('keeps the rest and what the sets are done against, and changes nothing for what was there before them', async () => {
    const t = setupTest()
    const { coach, client, exerciseId, page } = await setupExercise(t)
    const shown = async () => (await page())!.trainings[0]!.exercises[0]!
    // Rows from before there were any.
    const old = await t.run((ctx) => ctx.db.get('exercises', exerciseId))
    for (const field of ['load', 'level', 'rest']) expect(old).not.toHaveProperty(field)
    const id = await client.as.mutation(api.results.create, { exerciseId, date: WEEK, sets: [{ amount: 8, kg: 80 }] })
    expect(await shown()).not.toHaveProperty('load')
    expect((await shown()).results[0]!.sets).toEqual([{ amount: 8, kg: 80 }])

    const change = (fields: object) => coach.as.mutation(api.exercises.update, { id: exerciseId, fields: { ...RDL, ...fields } })
    await change({ load: 'level', level: ' 5–7 ', rest: 90 })
    expect(await shown()).toMatchObject({ load: 'level', level: '5–7', rest: 90 })
    // An app still open in an older version sends none of them.
    await change({ sets: 5 })
    expect(await shown()).toMatchObject({ sets: 5, load: 'level', level: '5–7', rest: 90 })
    await change({ load: 'kg', level: '', rest: null })
    expect(await shown()).not.toHaveProperty('load')
    expect(await shown()).not.toHaveProperty('rest')
    for (const rest of [0, 4, 7.5, 3601]) await expect(change({ rest })).rejects.toThrow('INVALID_REST')

    const sets = [{ amount: 8, kg: null, level: 6 }]
    const update = (sets: object[]) => client.as.mutation(api.results.update, { id, date: WEEK, sets: sets as SentSet[] })
    await update(sets)
    expect((await shown()).results[0]!.sets).toEqual(sets)
    await update([{ amount: 9, kg: null }])
    expect((await shown()).results[0]!.sets).toEqual([{ amount: 9, kg: null, level: 6 }])
    await update([{ amount: 9, kg: null, level: null }])
    expect((await shown()).results[0]!.sets).toEqual([{ amount: 9, kg: null }])
    for (const level of [0, 2.5, 101]) await expect(update([{ amount: 9, kg: null, level }])).rejects.toThrow('INVALID_SETS')
  })

  it('keeps the effort’s target and ratings as they are, whichever scale the coach chooses', async () => {
    const t = setupTest()
    const { coach, client, exerciseId, page } = await setupExercise(t)
    const shown = async () => (await page())!.trainings[0]!.exercises[0]!
    // From before there were any.
    await client.as.mutation(api.results.create, { exerciseId, date: '2026-12-01', sets: [{ amount: 8, kg: 80 }] })
    expect((await shown()).rir).toBeUndefined()

    const target = { min: 1, max: 2 }
    await coach.as.mutation(api.exercises.update, { id: exerciseId, fields: { ...RDL, rir: target } })
    const sets = [{ amount: 8, kg: 80, rir: 0 }, { amount: 8, kg: 80 }, { amount: 7, kg: 80, rir: 1.5 }]
    const id = await client.as.mutation(api.results.create, { exerciseId, date: WEEK, sets: sets.slice(0, 2) })
    await client.as.mutation(api.results.update, { id, date: WEEK, sets })
    const before = await shown()
    expect(before.rir).toEqual(target)
    expect(before.results.map((result) => result.sets)).toEqual([[{ amount: 8, kg: 80 }], sets])
    await coach.as.mutation(api.users.setEffortScale, { scale: 'rpe' })
    expect(await shown()).toEqual(before)

    // Timed, the target waits for the reps to come back; only a null takes it away.
    await coach.as.mutation(api.exercises.update, { id: exerciseId, fields: { ...RDL, measure: 'seconds', rir: target } })
    expect((await shown()).rir).toEqual(target)
    await coach.as.mutation(api.exercises.update, { id: exerciseId, fields: { ...RDL, rir: null } })
    expect(await shown()).not.toHaveProperty('rir')
  })

  it('loses no effort or weight to an app still open in a version that doesn’t know of them', async () => {
    const t = setupTest()
    const { coach, client, exerciseId, page } = await setupExercise(t)
    const shown = async () => (await page())!.trainings[0]!.exercises[0]!
    const target = { min: 1, max: 2 }
    await coach.as.mutation(api.exercises.update, { id: exerciseId, fields: { ...RDL, weight: '60–70', rir: target } })
    await coach.as.mutation(api.exercises.update, { id: exerciseId, fields: { ...RDL, sets: 5 } })
    expect(await shown()).toMatchObject({ sets: 5, weight: '60–70', rir: target })

    const id = await client.as.mutation(api.results.create, {
      exerciseId, date: WEEK, sets: [{ amount: 8, kg: 80, rir: 2 }, { amount: 7, kg: 80, rir: null }, { amount: 6, kg: 80, rir: 0 }],
    })
    const update = async (...sets: { amount: number; kg: number; rir?: number | null }[]) => {
      await client.as.mutation(api.results.update, { id, date: WEEK, sets })
      return (await shown()).results[0]!.sets
    }
    const [a, b, c] = [{ amount: 8, kg: 80 }, { amount: 7, kg: 80 }, { amount: 6, kg: 80 }]
    // As many sets as before: a corrected number is still the same set.
    expect(await update({ ...a, amount: 9 }, b, c)).toEqual([{ amount: 9, kg: 80, rir: 2 }, b, { ...c, rir: 0 }])
    // One more, or one less: only what is the same in the same place.
    expect(await update({ ...a, amount: 9 }, b, { ...c, kg: 85 }, c)).toEqual([{ amount: 9, kg: 80, rir: 2 }, b, { ...c, kg: 85 }, c])
    expect(await update({ ...a, amount: 9 }, c)).toEqual([{ amount: 9, kg: 80, rir: 2 }, c])
    // The app of today says it for every set.
    expect(await update({ ...a, rir: null }, { ...c, rir: 1 })).toEqual([a, { ...c, rir: 1 }])
  })

  it('lets the client and the coach put the exercises in another order, the same for both', async () => {
    const t = setupTest()
    const { coach, client, trainingId, exerciseId: rdl, page } = await setupExercise(t)
    const dips = await coach.as.mutation(api.exercises.create, { trainingId, fields: { ...RDL, name: 'Dipy' } })
    const names = async () => (await page())!.trainings[0]!.exercises.map(({ name }) => name)

    await client.as.mutation(api.trainings.reorder, { id: trainingId, order: [dips, rdl] })
    expect(await names()).toEqual(['Dipy', 'RDL'])
    // One added later goes last.
    await coach.as.mutation(api.exercises.create, { trainingId, fields: { ...RDL, name: 'Plank' } })
    expect(await names()).toEqual(['Dipy', 'RDL', 'Plank'])

    // The order has every exercise in the training, once.
    for (const order of [[dips], [dips, rdl, rdl], [dips, dips, rdl]]) {
      await expect(client.as.mutation(api.trainings.reorder, { id: trainingId, order })).rejects.toThrow('OTHER_EXERCISES')
    }
    const stranger = await signInAs(t, { name: 'Ewa', role: 'client' })
    await expect(stranger.as.mutation(api.trainings.reorder, { id: trainingId, order: [dips, rdl] })).rejects.toThrow()
  })

  it('lets a result stored with an unlikely year be corrected, with its day or without', async () => {
    const t = setupTest()
    const { coach, clientId, exerciseId } = await setupExercise(t)
    const sets = [{ amount: 8, kg: 80 }]
    const id = await t.run((ctx) => ctx.db.insert('results', { clientId, exerciseId, date: '0026-12-15', sets }))
    const update = (date: string) => coach.as.mutation(api.results.update, { id, date, sets: [{ amount: 9, kg: 80 }] })
    await update('0026-12-15')
    expect(await t.run((ctx) => ctx.db.get('results', id))).toMatchObject({ date: '0026-12-15', sets: [{ amount: 9 }] })
    await expect(update('0025-12-15')).rejects.toThrow('INVALID_DATE')
    await update('2026-12-15')
    await expect(update('0026-12-15')).rejects.toThrow('INVALID_DATE')
  })

  it('refuses what makes no sense', async () => {
    const t = setupTest()
    const { coach, clientId, trainingId, exerciseId } = await setupExercise(t)
    const result = (date: string, sets: { amount: number; kg: number | null; rir?: number }[]) =>
      coach.as.mutation(api.results.create, { exerciseId, date, sets })
    await expect(coach.as.mutation(api.trainings.create, { plan: { clientId }, name: '  ' })).rejects.toThrow('NAME_MISSING')
    await expect(coach.as.mutation(api.exercises.create, { trainingId, fields: { ...RDL, sets: 0 } })).rejects.toThrow('INVALID_SETS')
    await expect(coach.as.mutation(api.exercises.create, { trainingId, fields: { ...RDL, note: 'x'.repeat(501) } })).rejects.toThrow('TOO_LONG')
    await expect(result('2026-02-30', [{ amount: 1, kg: null }])).rejects.toThrow('INVALID_DATE')
    await expect(result('today', [{ amount: 1, kg: null }])).rejects.toThrow('INVALID_DATE')
    await expect(result('0026-12-15', [{ amount: 1, kg: null }])).rejects.toThrow('INVALID_DATE')
    await expect(result(WEEK, [])).rejects.toThrow('INVALID_SETS')
    await expect(result(WEEK, [{ amount: 1.5, kg: null }])).rejects.toThrow('INVALID_SETS')
    await expect(result(WEEK, [{ amount: 1, kg: Infinity }])).rejects.toThrow('INVALID_SETS')
    for (const rir of [-1, 5.5, 0.25, NaN]) {
      await expect(result(WEEK, [{ amount: 1, kg: null, rir }])).rejects.toThrow('INVALID_SETS')
    }
    for (const rir of [{ min: 2, max: 1 }, { min: 0, max: 6 }, { min: 0.3, max: 1 }]) {
      await expect(coach.as.mutation(api.exercises.create, { trainingId, fields: { ...RDL, rir } })).rejects.toThrow('INVALID_EFFORT')
      await expect(coach.as.mutation(api.exercises.update, { id: exerciseId, fields: { ...RDL, rir } })).rejects.toThrow('INVALID_EFFORT')
    }
  })

  it('keeps a plan to a size one screen can show', async () => {
    const t = setupTest()
    const { coach, clientId, trainingId } = await setupExercise(t)
    for (let i = 1; i < 10; i++) await coach.as.mutation(api.trainings.create, { plan: { clientId }, name: `${i}` })
    await expect(coach.as.mutation(api.trainings.create, { plan: { clientId }, name: 'X' })).rejects.toThrow('TOO_MANY_TRAININGS')
    for (let i = 1; i < 20; i++) await coach.as.mutation(api.exercises.create, { trainingId, fields: RDL })
    await expect(coach.as.mutation(api.exercises.create, { trainingId, fields: RDL })).rejects.toThrow('TOO_MANY_EXERCISES')
  })
})
