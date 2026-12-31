import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import type { Part } from './model/endurance'
import type { ExerciseFields } from './model/trainings'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

const DAY = '2026-12-14'
const RDL: ExerciseFields = { name: 'RDL', sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts: [] }
const STEADY: Part[] = [{ role: 'main', level: 'easy', seconds: 1200, pulse: { from: 130, to: 145 } }]
const INTERVALS: Part[] = [
  { role: 'warmUp', level: 'easy', seconds: 600 },
  { role: 'main', level: 'threshold', seconds: 360, intervals: { count: 2, restSeconds: 120, rest: 'jog' } },
]

/** A coach and a client with one endurance training, repeated twice. */
async function setup() {
  const t = setupTest()
  const coach = savingAtOnce(t, await signInAs(t, { name: 'Ola', role: 'coach' }))
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  const clientId = client.userId
  const plan = { clientId }
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const run = await coach.as.mutation(api.endurance.create, { plan, name: ' Bieg ', parts: INTERVALS })
  await coach.as.mutation(api.programs.setCycle, { plan, cycle: { kind: 'simple', repeats: 2 } })
  const page = async (step?: string) => (await client.as.query(api.trainings.ofClient, { clientId, weekStart: DAY, step }))!
  const save = (id: Id<'trainings'>, fields: object = {}, step = '1', date = DAY) =>
    client.as.mutation(api.endurance.save, { id, step, date, done: { planned: INTERVALS, ...fields }, isComplete: true })
  const last = () => coach.as.query(api.endurance.last, { plan })
  const rows = () => t.run((ctx) => ctx.db.query('enduranceResults').take(20))
  return { t, coach, client, clientId, plan, run, page, save, last, rows }
}

describe('planning endurance', () => {
  it('adds a training of its own, white, without exercises, and changes it', async () => {
    const { coach, plan, run, page } = await setup()
    const [first] = (await page()).trainings
    expect(first).toMatchObject({ name: 'Bieg', kind: 'endurance', color: 'a', exercises: [], endurance: { parts: INTERVALS, done: null, last: null } })
    // Strength trainings get the colours they would have without it.
    await coach.as.mutation(api.trainings.create, { plan, name: 'A' })
    await coach.as.mutation(api.trainings.create, { plan, name: 'B' })
    expect((await page()).trainings.map(({ color }) => color)).toEqual(['a', 'a', 'b'])

    await coach.as.mutation(api.endurance.update, { id: run, name: 'Rower', parts: STEADY })
    expect((await page()).trainings[0]).toMatchObject({ name: 'Rower', endurance: { parts: STEADY } })
    await expect(coach.as.mutation(api.endurance.update, { id: run, parts: null })).rejects.toThrow('INVALID_PARTS')
    await expect(coach.as.mutation(api.endurance.update, { id: run, parts: [] })).rejects.toThrow('INVALID_PARTS')
    await expect(coach.as.mutation(api.endurance.create, { plan, name: 'X', parts: [] })).rejects.toThrow('INVALID_PARTS')
    await expect(coach.as.mutation(api.exercises.create, { trainingId: run, fields: RDL })).rejects.toThrow('ENDURANCE_TRAINING')
  })

  it('adds a section to a strength training and takes it out', async () => {
    const { coach, plan, page } = await setup()
    const id = await coach.as.mutation(api.trainings.create, { plan, name: 'A' })
    await coach.as.mutation(api.exercises.create, { trainingId: id, fields: RDL })
    await coach.as.mutation(api.endurance.update, { id, parts: STEADY })
    const strength = async () => (await page()).trainings[1]!
    expect(await strength()).toMatchObject({ name: 'A', exercises: [{ name: 'RDL' }], endurance: { parts: STEADY } })
    expect((await strength()).kind).toBeUndefined()
    await coach.as.mutation(api.endurance.update, { id, parts: null })
    expect((await strength()).endurance).toBeUndefined()
  })

  it('is for the coach only, and the results for the two of them', async () => {
    const { t, coach, client, plan, run, save, rows } = await setup()
    const other = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
    const done = { planned: INTERVALS }
    for (const who of [other.as, t]) {
      await expect(who.mutation(api.endurance.create, { plan, name: 'X', parts: STEADY })).rejects.toThrow('NOT_YOUR_CLIENT')
      await expect(who.mutation(api.endurance.update, { id: run, parts: STEADY })).rejects.toThrow('TRAINING_NOT_FOUND')
      for (const isComplete of [true, false])
        await expect(who.mutation(api.endurance.save, { id: run, step: '1', date: DAY, done, isComplete })).rejects.toThrow('TRAINING_NOT_FOUND')
      expect(await who.query(api.endurance.last, { plan })).toBeNull()
    }
    await expect(client.as.mutation(api.endurance.create, { plan, name: 'X', parts: STEADY })).rejects.toThrow()
    await expect(client.as.mutation(api.endurance.update, { id: run, parts: STEADY })).rejects.toThrow()
    expect(await client.as.query(api.endurance.last, { plan })).toBeNull()
    // The coach enters results too, but doesn't complete a training for the client.
    await expect(coach.as.mutation(api.endurance.save, { id: run, step: '1', date: DAY, done, isComplete: true })).rejects.toThrow()
    expect(await rows()).toEqual([])
    await coach.as.mutation(api.endurance.save, { id: run, step: '1', date: DAY, done, isComplete: false })
    await save(run)
    expect(await rows()).toHaveLength(1)
  })
})

describe('the day of a result', () => {
  const inHours = (hours: number) => new Date(Date.now() + hours * 3_600_000).toISOString().slice(0, 10)

  it('is one that has come where the client is, also when it hasn’t yet in UTC', async () => {
    const { run, save, rows } = await setup()
    for (const date of [inHours(72), '1999-12-31', '2026-02-30']) {
      await expect(save(run, {}, '1', date)).rejects.toThrow('INVALID_DATE')
    }
    expect(await rows()).toEqual([])
    // The farthest ahead a phone can be, and the farthest behind.
    await save(run, {}, '1', inHours(14))
    await save(run, {}, '1', inHours(-12))
    expect(new Set((await rows()).map(({ date }) => date))).toEqual(new Set([inHours(14), inHours(-12)]))
  })

  it('of one saved before that was checked stays, so that it can still be corrected', async () => {
    const { t, run, save, rows } = await setup()
    await save(run, { meters: 5000 })
    const date = inHours(72)
    await t.run(async (ctx) => ctx.db.patch('enduranceResults', (await ctx.db.query('enduranceResults').unique())!._id, { date }))
    await save(run, { meters: 5100 }, '1', date)
    expect(await rows()).toMatchObject([{ date, meters: 5100 }])
  })
})

describe('a former coach', () => {
  it('can neither plan it nor read or change what was done', async () => {
    const { t, coach, clientId, plan, run, save } = await setup()
    await save(run, { meters: 5000 })
    await t.run(async (ctx) => ctx.db.patch('coachings', (await ctx.db.query('coachings').unique())!._id, { endedAt: 1 }))
    expect(await coach.as.query(api.endurance.last, { plan })).toBeNull()
    expect(await coach.as.query(api.trainings.ofClient, { clientId, weekStart: DAY, step: '1' })).toBeNull()
    expect(await coach.as.query(api.reviews.pending, { clientId })).toBeNull()
    await expect(coach.as.mutation(api.endurance.create, { plan, name: 'X', parts: STEADY })).rejects.toThrow('NOT_YOUR_CLIENT')
    await expect(coach.as.mutation(api.endurance.update, { id: run, parts: STEADY })).rejects.toThrow('TRAINING_NOT_FOUND')
    const done = { planned: INTERVALS }
    await expect(coach.as.mutation(api.endurance.save, { id: run, step: '1', date: DAY, done, isComplete: false })).rejects.toThrow('TRAINING_NOT_FOUND')
  })
})

describe('the review of a step with endurance', () => {
  it('has what was done of it, a training or a section, and nothing of what wasn’t', async () => {
    const { coach, client, clientId, plan, run, save } = await setup()
    const pending = async () => (await coach.as.query(api.reviews.pending, { clientId }))!
    const progress = (from = '') => coach.as.query(api.reviews.progress, { clientId, from })
    const [a, b] = [await coach.as.mutation(api.trainings.create, { plan, name: 'A' }), await coach.as.mutation(api.trainings.create, { plan, name: 'B' })]
    for (const id of [a, b]) await coach.as.mutation(api.endurance.update, { id, parts: STEADY })
    expect(await progress()).toMatchObject({ hasEndurance: false })
    await save(run, { meters: 5000, seconds: 1500 })
    expect((await pending()).endurance).toEqual([])
    const done = { planned: STEADY, meters: 3000 }
    await client.as.mutation(api.endurance.save, { id: a, step: '1', date: DAY, done, isComplete: false })
    // Its section was left out in B.
    for (const id of [a, b]) await client.as.mutation(api.trainings.complete, { id, step: '1', date: DAY })
    expect((await pending()).endurance).toMatchObject([
      { trainingId: run, step: '1', name: 'Bieg', isInPlan: true, done: { meters: 5000, seconds: 1500 } },
      { trainingId: a, name: 'A', done: { meters: 3000 } },
    ])
    expect(await progress()).toMatchObject({ exercises: [], hasEndurance: true })
    expect(await progress('2026-12-15')).toMatchObject({ hasEndurance: false })
    await coach.as.mutation(api.trainings.remove, { id: run })
    expect((await pending()).endurance).toMatchObject([{ trainingId: run, isInPlan: false }, { isInPlan: true }])
  })
})

describe('doing endurance', () => {
  it('completes the training with nothing filled in, and the round goes on', async () => {
    const { run, page, save } = await setup()
    expect(await save(run)).toEqual({ isCompleted: true, isGone: false })
    // Sent again, as when the answer got lost: nothing more happens.
    expect(await save(run)).toEqual({ isCompleted: true, isGone: false })
    const now = await page()
    expect(now).toMatchObject({ current: '2', trainings: [{ decision: null, endurance: { done: null, last: { date: DAY } } }] })
    expect(await page('1')).toMatchObject({ trainings: [{ decision: { isSkipped: false }, endurance: { done: { date: DAY }, last: null } }] })
  })

  it('keeps one result for a training and a day of a step, the newest', async () => {
    const { client, run, page, save, rows } = await setup()
    await save(run, { meters: 5000, seconds: 1500 })
    await client.as.mutation(api.endurance.save, {
      id: run,
      step: '1',
      date: DAY,
      done: { planned: INTERVALS, parts: [{ seconds: 600, meters: 1500 }, { seconds: 360, restSeconds: 120, meters: 1200 }, null] },
      isComplete: false,
    })
    expect(await rows()).toHaveLength(1)
    expect((await page('1')).trainings[0]!.endurance!.done).toMatchObject({ meters: 2700, seconds: 1080, parts: [{}, {}, null] })
    expect((await page()).paces).toEqual({ easy: 400, threshold: 300 })
    // The next round on the same day is another one.
    await save(run, { meters: 6000 }, '2')
    // It came later that day, so it is no last time of the first one.
    expect((await page('1')).trainings[0]!.endurance!.last).toBeNull()
    expect(await rows()).toHaveLength(2)
    expect((await page('2')).trainings[0]!.endurance).toMatchObject({ done: { meters: 6000 }, last: { meters: 2700 } })
    await expect(save(run, { meters: -1 })).rejects.toThrow('INVALID_RESULT')
  })

  it('keeps what was done when the coach has changed or removed the training meanwhile', async () => {
    const { coach, plan, run, page, save, rows } = await setup()
    await coach.as.mutation(api.trainings.create, { plan, name: 'A' })
    await coach.as.mutation(api.endurance.update, { id: run, parts: STEADY })
    await coach.as.mutation(api.trainings.remove, { id: run })
    expect(await save(run, { meters: 5000 })).toEqual({ isCompleted: false, isGone: true })
    expect(await rows()).toMatchObject([{ meters: 5000, planned: INTERVALS, step: '1', isSection: false }])
    // Of a step that isn't there any more, the day still tells when it was.
    expect(await save(run, { meters: 7000 }, 'gone')).toEqual({ isCompleted: false, isGone: true })
    expect((await rows())[1]!.step).toBeUndefined()
    expect((await page()).current).toBe('1')
  })

  it('says when only the step has passed or left the plan, or a new plan was started', async () => {
    const { coach, client, clientId, run, save } = await setup()
    expect(await save(run, {}, 'gone')).toEqual({ isCompleted: false, isGone: false })
    await client.as.mutation(api.trainings.skip, { id: run, step: '1', date: DAY })
    expect(await save(run)).toEqual({ isCompleted: false, isGone: false })
    const draft = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'client', clientId } })
    await coach.as.mutation(api.programs.confirm, { id: draft, start: 'now', today: '2026-12-15' })
    expect(await save(run, {}, '2')).toEqual({ isCompleted: false, isGone: true })
  })

  it('doesn’t complete a strength training with its section', async () => {
    const { coach, client, plan, page, rows } = await setup()
    const id = await coach.as.mutation(api.trainings.create, { plan, name: 'A' })
    await coach.as.mutation(api.endurance.update, { id, parts: STEADY })
    const done = { planned: STEADY, meters: 3000, seconds: 1200 }
    await client.as.mutation(api.endurance.save, { id, step: '1', date: DAY, done, isComplete: false })
    expect((await page()).trainings[1]).toMatchObject({ decision: null, endurance: { done: { meters: 3000 } } })
    expect(await rows()).toMatchObject([{ isSection: true }])
  })
})

describe('endurance in copies of a plan', () => {
  it('goes on for the same client: the parts come along, the results don’t, and the last time is found', async () => {
    const { coach, clientId, run, page, save } = await setup()
    await save(run, { meters: 5000 })
    const draft = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'client', clientId } })
    const [copy] = (await coach.as.query(api.programs.prepared, { id: draft }))!.trainings
    expect(copy).toMatchObject({ kind: 'endurance', endurance: { parts: INTERVALS, done: null, last: { meters: 5000 } } })
    await coach.as.mutation(api.programs.confirm, { id: draft, start: 'now', today: '2026-12-15' })
    expect((await page()).trainings[0]!.endurance).toMatchObject({ done: null, last: { meters: 5000, date: DAY } })
  })

  it('starts afresh for someone else', async () => {
    const { t, coach, clientId, run, save } = await setup()
    await save(run, { meters: 5000 })
    const other = await signInAs(t, { name: 'Ewa', role: 'client' })
    await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId: other.userId }))
    const draft = await coach.as.mutation(api.programs.prepare, { clientId: other.userId, from: { kind: 'client', clientId } })
    const [copy] = (await coach.as.query(api.programs.prepared, { id: draft }))!.trainings
    expect(copy!.endurance).toEqual({ parts: INTERVALS, done: null, last: null, isSkipped: false })
    expect((await t.run((ctx) => ctx.db.get('trainings', copy!.id)))!.lineId).toBeUndefined()
  })
})

describe('the last endurance training', () => {
  it('is the one done or added last, also of an earlier plan, and there is none in a template', async () => {
    const { t, coach, clientId, plan, run, save, last } = await setup()
    expect(await last()).toEqual({ trainingId: run, name: 'Bieg', parts: INTERVALS, date: null })
    await save(run)
    expect(await last()).toMatchObject({ trainingId: run, date: DAY })
    // Added after that, so it is the newer one, until it is taken out.
    const newer = await coach.as.mutation(api.endurance.create, { plan, name: 'Rower', parts: STEADY, from: run })
    expect(await last()).toMatchObject({ trainingId: newer, date: null })
    expect((await t.run((ctx) => ctx.db.get('trainings', newer)))!.lineId).toBe(run)
    await coach.as.mutation(api.trainings.remove, { id: newer })
    expect(await last()).toMatchObject({ trainingId: run })

    const draft = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'client', clientId } })
    expect(await coach.as.query(api.endurance.last, { plan: { programId: draft } })).toMatchObject({ trainingId: run })
    const template = await t.run((ctx) =>
      ctx.db.insert('programs', { coachId: coach.userId, state: 'template', name: 'T', cycle: { kind: 'simple', repeats: 1 } }),
    )
    expect(await coach.as.query(api.endurance.last, { plan: { programId: template } })).toBeNull()
    // Nobody goes on from someone else's results.
    const inTemplate = await coach.as.mutation(api.endurance.create, { plan: { programId: template }, name: 'X', parts: STEADY, from: run })
    expect((await t.run((ctx) => ctx.db.get('trainings', inTemplate)))!.lineId).toBeUndefined()
  })

  it('is no section of a strength training', async () => {
    const { coach, client, plan, run, last } = await setup()
    const id = await coach.as.mutation(api.trainings.create, { plan, name: 'A' })
    await coach.as.mutation(api.endurance.update, { id, parts: STEADY })
    await client.as.mutation(api.endurance.save, { id, step: '1', date: DAY, done: { planned: STEADY }, isComplete: false })
    expect(await last()).toMatchObject({ trainingId: run, date: null })
  })
})
