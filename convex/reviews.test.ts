import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import type { ExerciseFields } from './model/trainings'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

const RDL: ExerciseFields = { name: 'RDL', sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts: ['glutes'] }

/** A client with a plan of one training, A, of one exercise, repeated a number of times. */
async function setup(repeats = 2) {
  const t = setupTest()
  const coach = savingAtOnce(t, await signInAs(t, { name: 'Ola', role: 'coach' }))
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  const clientId = client.userId
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const a = await coach.as.mutation(api.trainings.create, { plan: { clientId }, name: 'A' })
  const exerciseId = await coach.as.mutation(api.exercises.create, { trainingId: a, fields: RDL })
  await coach.as.mutation(api.programs.setCycle, { plan: { clientId }, cycle: { kind: 'simple', repeats } })
  const complete = (step: string, date: string, id: Id<'trainings'> = a) =>
    client.as.mutation(api.trainings.complete, { id, step, date })
  const lift = (exerciseId: Id<'exercises'>, date: string, kg: number) =>
    client.as.mutation(api.results.create, { exerciseId, date, sets: [{ amount: 8, kg }] })
  const pending = async () => (await coach.as.query(api.reviews.pending, { clientId }))!
  const finish = async (text = '') => {
    const [step] = (await pending()).steps
    await coach.as.mutation(api.reviews.finish, { clientId, stepId: step?.id, text })
  }
  const mine = () => client.as.query(api.reviews.mine, {})
  const page = async () => (await coach.as.query(api.trainings.ofClient, { clientId, weekStart: '2026-12-14' }))!
  const extend = () => coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'client', clientId } })
  const confirm = (id: Id<'programs'>, today: string) =>
    coach.as.mutation(api.programs.confirm, { id, start: 'now', today })
  return { t, coach, client, clientId, a, exerciseId, complete, lift, pending, finish, mine, page, extend, confirm }
}

describe('a review', () => {
  it('waits for each finished round, while the client goes on', async () => {
    const { a, client, coach, clientId, complete, pending, finish, mine } = await setup(3)
    await complete('1', '2026-12-01')
    await complete('2', '2026-12-08')
    await client.as.mutation(api.comments.create, { trainingId: a, text: 'Ciężko' })
    expect((await pending()).steps).toMatchObject([
      { place: { number: 1, all: 3 }, finishedOn: '2026-12-01', trainings: [{ name: 'A', isSkipped: false }] },
      { place: { number: 2, all: 3 } },
    ])
    await finish()
    await finish('  Świetnie ')
    expect((await pending()).steps).toEqual([])
    expect(await mine()).toMatchObject([
      { coachName: 'Ola', text: 'Świetnie', place: { number: 2, all: 3 }, changes: [] },
      { text: '', place: { number: 1, all: 3 } },
    ])
    expect((await coach.as.query(api.coachings.board, { weekStart: '2026-12-07' }))[0]).toMatchObject({
      toReview: 0, remarks: { new: 0, current: 1, newest: null }, step: 3,
    })
    expect(await coach.as.query(api.comments.fresh, { clientId })).toEqual([])
  })

  it('can show what was done in the reviewed cycle only, or in the one the client is at', async () => {
    const { coach, client, clientId, exerciseId, complete, lift, pending, finish } = await setup(3)
    await lift(exerciseId, '2026-12-01', 50)
    await complete('1', '2026-12-01')
    // The next cycle begins the same day.
    await lift(exerciseId, '2026-12-01', 60)
    await lift(exerciseId, '2026-12-20', 70)
    const { kind, steps } = await pending()
    expect(kind).toBe('simple')
    const progress = (step: Id<'finishedSteps'> | null) => coach.as.query(api.reviews.progress, { clientId, from: '', step })
    const kgIn = async (step: Id<'finishedSteps'> | null) =>
      (await progress(step))!.exercises.flatMap(({ results }) => results.map(({ sets }) => sets[0]!.kg))
    expect(await progress(steps[0]!.id)).toMatchObject({ completed: 1, sets: 1 })
    expect(await kgIn(steps[0]!.id)).toEqual([50])
    await finish()
    expect(await progress(null)).toMatchObject({ completed: 0, sets: 2 })
    expect(await kgIn(null)).toEqual([60, 70])
    expect(await client.as.query(api.reviews.progress, { clientId, from: '', step: null })).toBeNull()
  })

  it('says nothing of what the client was told when the plan was saved', async () => {
    const { coach, exerciseId, complete, finish, mine } = await setup(3)
    await complete('1', '2026-12-01')
    await coach.as.mutation(api.exercises.update, { id: exerciseId, fields: { ...RDL, sets: 5 } })
    await finish()
    expect((await mine())[0]!.changes).toEqual([])
  })

  it('is next in line behind older ones of every current client', async () => {
    const { t, coach, client, clientId, complete, finish } = await setup(3)
    const second = await signInAs(t, { role: 'client' })
    const coachingId = await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId: second.userId }))
    const b = await coach.as.mutation(api.trainings.create, { plan: { clientId: second.userId }, name: 'B' })
    const queue = async () => (await coach.as.query(api.reviews.queue, {})).map((step) => step.clientId)
    expect(await queue()).toEqual([])
    await complete('1', '2026-12-01')
    await second.as.mutation(api.trainings.complete, { id: b, step: '1', date: '2026-12-01' })
    await complete('2', '2026-12-08')
    expect(await queue()).toEqual([clientId, second.userId, clientId])
    await finish()
    expect(await queue()).toEqual([second.userId, clientId])
    await t.run((ctx) => ctx.db.patch('coachings', coachingId, { endedAt: 1 }))
    expect(await queue()).toEqual([clientId])
    expect(await client.as.query(api.reviews.queue, {})).toEqual([])
  })

  it('is closed to everyone but the current coach', async () => {
    const { t, client, clientId, complete, pending } = await setup()
    await complete('1', '2026-12-01')
    const stepId = (await pending()).steps[0]!.id
    const other = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
    for (const who of [client.as, other.as, t]) {
      expect(await who.query(api.reviews.pending, { clientId })).toBeNull()
      expect(await who.query(api.reviews.progress, { clientId, from: '' })).toBeNull()
      await expect(who.mutation(api.reviews.finish, { clientId, stepId, text: '' })).rejects.toThrow(/NOT_YOUR_CLIENT|NOT_ALLOWED/)
    }
    // Nor can a coach finish another client's step as their own client's.
    const theirs = await signInAs(t, { role: 'client' })
    await t.run((ctx) => ctx.db.insert('coachings', { coachId: other.userId, clientId: theirs.userId }))
    await expect(other.as.mutation(api.reviews.finish, { clientId: theirs.userId, stepId, text: '' })).rejects.toThrow('STEP_NOT_FOUND')
    expect((await pending()).steps).toHaveLength(1)
  })
})

describe('the next cycle', () => {
  it('is a copy to adjust, whose graphs go on, and the earlier plan stays in the history', async () => {
    const { t, coach, clientId, exerciseId, complete, lift, page, pending, extend, confirm, finish } = await setup(1)
    await lift(exerciseId, '2026-12-01', 50)
    await complete('1', '2026-12-01')
    expect((await page()).current).toBeNull()
    const draft = await extend()
    const copy = (await coach.as.query(api.programs.prepared, { id: draft }))!.trainings[0]!.exercises[0]!
    expect(copy.results).toHaveLength(1)
    await coach.as.mutation(api.exercises.update, { id: copy.id, fields: { ...RDL, sets: 5, rir: { min: 1, max: 1 } } })
    // Nothing changes for the client before the coach confirms.
    expect(await page()).toMatchObject({ current: null, trainings: [{ exercises: [{ sets: 3 }] }] })
    await confirm(draft, '2026-12-07')
    await lift(copy.id, '2026-12-08', 60)
    expect((await page()).trainings[0]!.exercises[0]).toMatchObject({
      sets: 5,
      results: [{ date: '2026-12-01' }, { date: '2026-12-08' }],
    })
    // An old result can still be corrected.
    const old = (await page()).trainings[0]!.exercises[0]!.results[0]!
    await coach.as.mutation(api.results.update, { id: old.id, date: old.date, sets: [{ amount: 8, kg: 52.5, rir: 1.5 }] })

    // The round waiting is of the plan before, and so is the time to look at.
    expect(await pending()).toMatchObject({ steps: [{}], cycleFrom: '', programFrom: '' })
    await finish()
    // This cycle, the whole program and the whole history are different times.
    expect(await pending()).toMatchObject({ cycleFrom: '2026-12-07', programFrom: '' })
    const kgSince = async (from: string) =>
      (await coach.as.query(api.reviews.progress, { clientId, from }))!.exercises.map(({ results }) => results.map(({ sets }) => sets[0]!.kg))
    expect(await kgSince('2026-12-07')).toEqual([[60]])
    expect(await kgSince('')).toEqual([[52.5, 60]])
    expect((await coach.as.query(api.reviews.progress, { clientId, from: '' }))!.exercises[0]!.results[0]!.sets[0]!.rir).toBe(1.5)
    // The next cycle after this one keeps the target.
    const next = (await coach.as.query(api.programs.prepared, { id: await extend() }))!
    expect(next.trainings[0]!.exercises[0]).toMatchObject({ rir: { min: 1, max: 1 }, results: [{ sets: [{ rir: 1.5 }] }, {}] })
    expect(await t.run((ctx) => ctx.db.query('programs').take(9))).toMatchObject([{ state: 'ended' }, { state: 'active' }, { state: 'draft' }])
  })

  it('can be an earlier plan of the same client, and nobody else’s', async () => {
    const { t, coach, client, clientId, exerciseId, complete, lift, page, confirm } = await setup(1)
    await lift(exerciseId, '2026-12-01', 50)
    await complete('1', '2026-12-01')
    const scratch = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'scratch' } })
    await coach.as.mutation(api.trainings.create, { plan: { programId: scratch }, name: 'N' })
    expect(await coach.as.query(api.programs.earlier, { clientId })).toEqual([])
    await confirm(scratch, '2026-12-08')
    const [earlier] = await coach.as.query(api.programs.earlier, { clientId })
    expect(earlier).toMatchObject({ name: null, startedOn: null, trainings: ['A'] })
    expect(await client.as.query(api.programs.earlier, { clientId })).toEqual([])

    const other = await signInAs(t, { role: 'client' })
    await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId: other.userId }))
    const from = { kind: 'plan' as const, id: earlier!.id }
    await expect(coach.as.mutation(api.programs.prepare, { clientId: other.userId, from })).rejects.toThrow('PLAN_NOT_FOUND')
    await confirm(await coach.as.mutation(api.programs.prepare, { clientId, from }), '2026-12-15')
    expect((await page()).trainings).toMatchObject([{ name: 'A', exercises: [{ results: [{ date: '2026-12-01' }] }] }])
  })

  it('is never given by a review alone, which leaves the client in urgent need of a plan', async () => {
    const { coach, clientId, complete, finish, page, mine } = await setup(1)
    await complete('1', '2026-12-01')
    await finish()
    const card = async () => (await coach.as.query(api.coachings.board, { weekStart: '2026-12-07' }))[0]!
    expect(await card()).toMatchObject({ hasPlan: true, step: null, toReview: 0 })
    const scratch = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'scratch' } })
    expect(await card()).toMatchObject({ step: null })
    await coach.as.mutation(api.trainings.create, { plan: { programId: scratch }, name: 'N' })
    await coach.as.mutation(api.programs.confirm, { id: scratch, start: 'now', today: '2026-12-08' })
    expect(await card()).toMatchObject({ step: 1 })
    expect((await page()).trainings).toMatchObject([{ name: 'N' }])
    await finish('Nowy blok')
    expect((await mine())[0]!.changes).toEqual([{ kind: 'added', what: 'plan', name: '' }])
  })
})
