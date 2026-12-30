import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import type { ExerciseFields } from './model/trainings'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

const DAY = '2026-12-14'
const RDL: ExerciseFields = { name: 'RDL', sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts: [] }

/** A coach and a client with two trainings, A and B. */
async function setupPlan(repeats = 1) {
  const t = setupTest()
  const coach = savingAtOnce(t, await signInAs(t, { name: 'Ola', role: 'coach' }))
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  const clientId = client.userId
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const a = await coach.as.mutation(api.trainings.create, { plan: { clientId }, name: 'A' })
  const b = await coach.as.mutation(api.trainings.create, { plan: { clientId }, name: 'B' })
  const setCycle = (repeats: number) =>
    coach.as.mutation(api.programs.setCycle, { plan: { clientId }, cycle: { kind: 'simple', repeats } })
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
      await expect(stranger.as.mutation(decide, args)).rejects.toThrow('TRAINING_NOT_FOUND')
    }
    const cycle = { kind: 'simple' as const, repeats: 3 }
    await expect(client.as.mutation(api.programs.setCycle, { plan: { clientId }, cycle })).rejects.toThrow('NOT_ALLOWED')
    await expect(stranger.as.mutation(api.programs.setCycle, { plan: { clientId }, cycle })).rejects.toThrow('NOT_YOUR_CLIENT')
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
    await forgetProgram(t, clientId)
    expect(await page()).toMatchObject({ cycle: { repeats: 1 }, current: '1', trainings: [{ name: 'A' }, { name: 'B' }] })
    await complete(a)
    await setCycle(2)
    expect(await page()).toMatchObject({ current: '1', trainings: [{ decision: { date: DAY } }, { decision: null }] })
    expect(await t.run((ctx) => ctx.db.query('programs').withIndex('by_clientId_and_state', (q) => q.eq('clientId', clientId)).take(9))).toHaveLength(1)
  })
})

/** Makes the client's plan one from before programs: trainings only. */
const forgetProgram = (t: Awaited<ReturnType<typeof setupPlan>>['t'], clientId: Id<'users'>) =>
  t.run(async (ctx) => {
    const active = await ctx.db
      .query('programs')
      .withIndex('by_clientId_and_state', (q) => q.eq('clientId', clientId).eq('state', 'active'))
      .unique()
    for (const training of await ctx.db.query('trainings').take(9)) {
      if (training.programId === active!._id) await ctx.db.patch('trainings', training._id, { programId: undefined })
    }
    await ctx.db.delete('programs', active!._id)
  })

/** A template of the coach's with one training of one exercise. */
async function setupTemplate(repeats = 2) {
  const setup = await setupPlan(repeats)
  const { coach } = setup
  const template = await coach.as.mutation(api.programs.createTemplate, { name: 'Siła' })
  const trainingId = await coach.as.mutation(api.trainings.create, { plan: { programId: template }, name: 'T' })
  const exerciseId = await coach.as.mutation(api.exercises.create, { trainingId, fields: RDL })
  await coach.as.mutation(api.programs.setCycle, { plan: { programId: template }, cycle: { kind: 'simple', repeats: 3 } })
  const prepared = (id: string) => coach.as.query(api.programs.prepared, { id })
  const confirm = (id: Id<'programs'>, start: 'now' | 'after') =>
    coach.as.mutation(api.programs.confirm, { id, start, today: '2026-12-20' })
  return { ...setup, template, trainingId, exerciseId, prepared, confirm }
}

describe('a template', () => {
  it('is listed, renamed and deleted by its coach', async () => {
    const { t, coach, template, prepared } = await setupTemplate()
    await coach.as.mutation(api.programs.rename, { id: template, name: ' Masa ' })
    expect(await coach.as.query(api.programs.templates, {})).toMatchObject([
      { id: template, name: 'Masa', cycle: { repeats: 3 }, trainings: ['T'] },
    ])
    await coach.as.mutation(api.programs.remove, { id: template })
    expect(await coach.as.query(api.programs.templates, {})).toEqual([])
    expect(await prepared(template)).toBeNull()
    expect(await t.run((ctx) => ctx.db.query('exercises').take(9))).toEqual([])
  })

  it('gives a client a copy that has nothing more to do with it', async () => {
    const { coach, client, clientId, template, exerciseId, prepared, confirm, page } = await setupTemplate()
    const draft = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'plan', id: template } })
    expect(await prepared(draft)).toMatchObject({ state: 'draft', client: { name: 'Marek' }, isClientBusy: true })
    // Adjusted for this client, who still sees the old plan.
    const copy = (await prepared(draft))!.trainings[0]!
    await coach.as.mutation(api.exercises.update, { id: copy.exercises[0]!.id, fields: { ...RDL, sets: 5 } })
    expect(await page()).toMatchObject({ draft, trainings: [{ name: 'A' }, { name: 'B' }] })
    const clientPage = await client.as.query(api.trainings.ofClient, { clientId, weekStart: DAY })
    expect(clientPage).toMatchObject({ draft: null, trainings: [{ name: 'A' }, { name: 'B' }] })

    await confirm(draft, 'now')
    await coach.as.mutation(api.exercises.update, { id: exerciseId, fields: { ...RDL, sets: 1 } })
    expect(await page()).toMatchObject({
      draft: null, current: '1', cycle: { repeats: 3 }, trainings: [{ name: 'T', exercises: [{ sets: 5 }] }],
    })
    expect((await prepared(template))!.trainings[0]!.exercises[0]!.sets).toBe(1)
    expect(await prepared(draft)).toBeNull()
  })

  it('is closed to everyone but its coach', async () => {
    const { t, coach, client, clientId, template, trainingId, exerciseId } = await setupTemplate()
    const other = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
    const draft = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'plan', id: template } })
    for (const who of [other.as, client.as, t]) {
      for (const id of [template, draft]) {
        expect(await who.query(api.programs.prepared, { id })).toBeNull()
        await expect(who.mutation(api.programs.rename, { id, name: 'X' })).rejects.toThrow('PLAN_NOT_FOUND')
        await expect(who.mutation(api.programs.remove, { id })).rejects.toThrow('PLAN_NOT_FOUND')
        await expect(who.mutation(api.programs.confirm, { id, start: 'now', today: DAY })).rejects.toThrow('PLAN_NOT_FOUND')
        await expect(who.mutation(api.trainings.create, { plan: { programId: id }, name: 'X' })).rejects.toThrow('PLAN_NOT_FOUND')
      }
      await expect(who.mutation(api.trainings.remove, { id: trainingId })).rejects.toThrow('TRAINING_NOT_FOUND')
      await expect(who.mutation(api.exercises.update, { id: exerciseId, fields: RDL })).rejects.toThrow('EXERCISE_NOT_FOUND')
      await expect(who.mutation(api.programs.prepare, { clientId, from: { kind: 'plan', id: template } })).rejects.toThrow(/NOT_YOUR_CLIENT|NOT_ALLOWED/)
    }
    expect(await other.as.query(api.programs.templates, {})).toEqual([])
    // Nor may the coach use someone else's template, or do in one what only a client's plan has.
    const theirs = await other.as.mutation(api.programs.createTemplate, { name: 'Y' })
    await expect(coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'plan', id: theirs } })).rejects.toThrow('PLAN_NOT_FOUND')
    await expect(
      coach.as.mutation(api.results.create, { exerciseId, date: DAY, sets: [{ amount: 1, kg: null }] }),
    ).rejects.toThrow('NOT_ALLOWED')
  })
})

describe('a plan for a client', () => {
  it('can wait until the one they have is over', async () => {
    const { coach, clientId, a, b, template, confirm, page, complete, prepared } = await setupTemplate(1)
    const first = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'plan', id: template } })
    await expect(coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'plan', id: template } })).rejects.toThrow('DRAFT_EXISTS')
    await confirm(first, 'after')
    // Another one for later takes its place.
    const next = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'plan', id: template } })
    await confirm(next, 'after')
    expect(await prepared(first)).toBeNull()
    expect(await page()).toMatchObject({ next, draft: null, trainings: [{ name: 'A' }, { name: 'B' }] })
    await complete(a)
    await complete(b)
    expect(await page()).toMatchObject({ next: null, current: '1', steps: [{}, {}, {}], trainings: [{ name: 'T' }] })
  })

  it('can wait for a plan from before cycles too', async () => {
    const { t, coach, clientId, template, confirm, page, prepared } = await setupTemplate(1)
    await forgetProgram(t, clientId)
    const draft = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'plan', id: template } })
    expect(await prepared(draft)).toMatchObject({ isClientBusy: true })
    await confirm(draft, 'after')
    expect(await page()).toMatchObject({ next: draft, trainings: [{ name: 'A' }, { name: 'B' }] })
  })

  it('does not start once it is emptied, until the coach fills and confirms it', async () => {
    const { coach, clientId, a, b, template, confirm, page, complete, prepared } = await setupTemplate(1)
    const next = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'plan', id: template } })
    await confirm(next, 'after')
    await coach.as.mutation(api.trainings.remove, { id: (await prepared(next))!.trainings[0]!.id })
    await complete(a)
    await complete(b)
    expect(await page()).toMatchObject({ next, current: null, trainings: [{ name: 'A' }, { name: 'B' }] })
    await coach.as.mutation(api.trainings.create, { plan: { programId: next }, name: 'N' })
    await confirm(next, 'now')
    expect(await page()).toMatchObject({ next: null, current: '1', trainings: [{ name: 'N' }] })
  })

  it('left as a draft by an earlier coach is hidden, and gives way to a new one', async () => {
    const { t, coach, clientId, template, page, prepared } = await setupTemplate(1)
    const old = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'plan', id: template } })
    const other = savingAtOnce(t, await signInAs(t, { name: 'Ewa', role: 'coach' }))
    await t.run(async (ctx) => {
      const coaching = await ctx.db.query('coachings').unique()
      await ctx.db.patch('coachings', coaching!._id, { endedAt: 1 })
      await ctx.db.insert('coachings', { coachId: other.userId, clientId })
    })
    expect(await page().catch(() => null)).toBeNull()
    const seen = () => other.as.query(api.trainings.ofClient, { clientId, weekStart: DAY })
    expect(await seen()).toMatchObject({ draft: null })
    const draft = await other.as.mutation(api.programs.prepare, { clientId, from: { kind: 'scratch' } })
    expect(await seen()).toMatchObject({ draft })
    expect(await prepared(old)).toBeNull()
  })

  it('starts at once when there is nothing left to do', async () => {
    const { t, coach, a, b, clientId, template, confirm, page, complete } = await setupTemplate(1)
    await complete(a)
    await complete(b)
    const draft = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'plan', id: template } })
    await confirm(draft, 'after')
    expect(await page()).toMatchObject({ next: null, current: '1', trainings: [{ name: 'T' }] })
    // The old plan stays, but closed.
    await expect(complete(a, '1')).rejects.toThrow('TRAINING_NOT_FOUND')
    expect(await t.run((ctx) => ctx.db.query('completions').take(9))).toHaveLength(2)
  })

  it('needs a training, and a client who is still the coach’s', async () => {
    const { t, coach, clientId, confirm } = await setupTemplate()
    const empty = await coach.as.mutation(api.programs.createTemplate, { name: 'E' })
    const draft = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'plan', id: empty } })
    await expect(confirm(draft, 'now')).rejects.toThrow('PLAN_EMPTY')
    await t.run(async (ctx) => {
      const coaching = await ctx.db.query('coachings').unique()
      await ctx.db.patch('coachings', coaching!._id, { endedAt: 1 })
    })
    await expect(confirm(draft, 'now')).rejects.toThrow('PLAN_NOT_FOUND')
  })
})

describe('another client’s plan', () => {
  /** The coach's second client, who has no plan. */
  async function setupTwo() {
    const setup = await setupPlan(3)
    const { t, coach, client, a } = setup
    const second = await signInAs(t, { role: 'client' })
    await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId: second.userId }))
    const exerciseId = await coach.as.mutation(api.exercises.create, { trainingId: a, fields: { ...RDL, rir: { min: 1, max: 2 } } })
    await client.as.mutation(api.results.create, { exerciseId, date: DAY, sets: [{ amount: 8, kg: 50 }] })
    await client.as.mutation(api.comments.create, { trainingId: a, text: 'Ciężko' })
    const pageOf = async (clientId: Id<'users'>) =>
      (await coach.as.query(api.trainings.ofClient, { clientId, weekStart: DAY }))!
    return { ...setup, second, exerciseId, pageOf }
  }

  it('is copied whole, without results or comments, and is separate afterwards', async () => {
    const { coach, clientId, second, exerciseId, pageOf } = await setupTwo()
    const draft = await coach.as.mutation(api.programs.prepare, {
      clientId: second.userId,
      from: { kind: 'client', clientId },
    })
    expect((await pageOf(second.userId)).trainings).toEqual([])
    await coach.as.mutation(api.programs.confirm, { id: draft, start: 'now', today: DAY })
    const copied = await pageOf(second.userId)
    expect(copied).toMatchObject({
      cycle: { repeats: 3 },
      trainings: [{ name: 'A', hasComments: false, exercises: [{ name: 'RDL', rir: { min: 1, max: 2 }, results: [] }] }, { name: 'B' }],
    })
    const copy = copied.trainings[0]!.exercises[0]!.id
    await second.as.mutation(api.results.create, { exerciseId: copy, date: DAY, sets: [{ amount: 8, kg: 20 }] })
    await coach.as.mutation(api.exercises.update, { id: copy, fields: { ...RDL, sets: 1 } })
    const original = (await pageOf(clientId)).trainings[0]!.exercises[0]!
    expect(original).toMatchObject({ id: exerciseId, sets: RDL.sets, results: [{ sets: [{ kg: 50 }] }] })
  })

  it('has to be of the coach’s own current client', async () => {
    const { t, coach, clientId, second } = await setupTwo()
    const stranger = await signInAs(t, { role: 'client' })
    const prepare = (to: Id<'users'>, from: Id<'users'>) =>
      coach.as.mutation(api.programs.prepare, { clientId: to, from: { kind: 'client', clientId: from } })
    await expect(prepare(second.userId, stranger.userId)).rejects.toThrow('NOT_YOUR_CLIENT')
    await expect(prepare(stranger.userId, clientId)).rejects.toThrow('NOT_YOUR_CLIENT')
    await t.run(async (ctx) => {
      const coaching = (await ctx.db.query('coachings').take(9)).find((each) => each.clientId === clientId)!
      await ctx.db.patch('coachings', coaching._id, { endedAt: 1 })
    })
    await expect(prepare(second.userId, clientId)).rejects.toThrow('NOT_YOUR_CLIENT')
  })
})
