import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { ExerciseFields } from './model/trainings'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

const RDL: ExerciseFields = { name: 'RDL', sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts: ['hamstrings'] }
const PLANK: ExerciseFields = { ...RDL, name: 'Plank', measure: 'seconds', bodyParts: ['abs'] }

/** A client with a plan of three rounds of two trainings: A with RDL and a plank, and B with RDL. */
async function setup() {
  const t = setupTest()
  const coach = savingAtOnce(t, await signInAs(t, { name: 'Ola', role: 'coach' }))
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  const clientId = client.userId
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const plan = { clientId }
  const a = await coach.as.mutation(api.trainings.create, { plan, name: 'A' })
  const b = await coach.as.mutation(api.trainings.create, { plan, name: 'B' })
  const rdlA = await coach.as.mutation(api.exercises.create, { trainingId: a, fields: RDL })
  const plank = await coach.as.mutation(api.exercises.create, { trainingId: a, fields: PLANK })
  const rdlB = await coach.as.mutation(api.exercises.create, { trainingId: b, fields: RDL })
  await coach.as.mutation(api.programs.setCycle, { plan, cycle: { kind: 'simple', repeats: 3 } })
  const page = (as: typeof client.as) => as.query(api.trainings.ofClient, { clientId, weekStart: '2026-12-14' })
  const lift = (exerciseId: typeof rdlA, date: string, sets: { amount: number; kg: number | null }[]) =>
    client.as.mutation(api.results.create, { exerciseId, date, sets })
  const decide = (id: typeof a, step: string, date: string, isSkipped = false) =>
    client.as.mutation(isSkipped ? api.trainings.skip : api.trainings.complete, { id, step, date })
  return { coach, client, a, b, rdlA, plank, rdlB, page, lift, decide }
}

describe('a round’s summary', () => {
  it('waits for the client after each round, with the sets it had for each body part', async () => {
    const { coach, client, a, b, rdlA, plank, rdlB, page, lift, decide } = await setup()
    const worked = async () => (await page(client.as))!.summary!.bodyParts.filter(({ sets }) => sets > 0)

    // Round 1: three sets of A's RDL and a plank, B skipped after a set of it.
    await lift(rdlA, '2026-12-14', [{ amount: 8, kg: 50 }, { amount: 8, kg: 50 }, { amount: 8, kg: null }])
    await lift(plank, '2026-12-14', [{ amount: 60, kg: null }])
    await lift(rdlB, '2026-12-15', [{ amount: 8, kg: 50 }])
    await decide(a, '1', '2026-12-14')
    expect((await page(client.as))!.summary).toBeNull()
    await decide(b, '1', '2026-12-15', true)
    const first = (await page(client.as))!.summary!
    expect(first).toMatchObject({ kind: 'simple', number: 1, all: 3 })
    expect(await worked()).toEqual([{ part: 'abs', sets: 1 }, { part: 'hamstrings', sets: 3 }])
    // Only the client is told.
    expect((await page(coach.as))!.summary).toBeNull()

    await client.as.mutation(api.trainings.seeSummary, { id: first.id })
    expect((await page(client.as))!.summary).toBeNull()

    // Round 2, in another week: a result on another day isn't the round's.
    await lift(rdlA, '2026-12-21', [{ amount: 8, kg: 55 }])
    await lift(rdlB, '2026-12-22', [{ amount: 10, kg: 40 }])
    await lift(rdlB, '2026-12-20', [{ amount: 10, kg: 100 }])
    await decide(a, '2', '2026-12-21')
    await decide(b, '2', '2026-12-22')
    expect((await page(client.as))!.summary).toMatchObject({ number: 2 })
    expect(await worked()).toEqual([{ part: 'hamstrings', sets: 2 }])
  })

  it('is the client’s own to confirm', async () => {
    const { coach, a, b, page, decide, client } = await setup()
    await decide(a, '1', '2026-12-14')
    await decide(b, '1', '2026-12-14')
    const { id } = (await page(client.as))!.summary!
    await expect(coach.as.mutation(api.trainings.seeSummary, { id })).rejects.toThrow('NOT_FOUND')
    const { number, bodyParts } = (await page(client.as))!.summary!
    expect(number).toBe(1)
    expect(bodyParts.every(({ sets }) => sets === 0)).toBe(true)
  })
})
