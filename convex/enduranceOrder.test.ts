import { describe, expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import type { Part } from './model/endurance'
import type { ExerciseFields } from './model/trainings'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

const RDL: ExerciseFields = { name: 'RDL', sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts: [] }
const RUN: Part[] = [{ role: 'main', level: 'easy', seconds: 1200 }]
const WEEK = { weekStart: '2026-12-14' }

/** A client who follows a plan of one training, with RDL and Dipy and then endurance. Nothing in it waits. */
async function setup() {
  const t = setupTest()
  const coach = await signInAs(t, { name: 'Ola', role: 'coach' })
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  const clientId = client.userId
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const plan = { clientId }
  const { as } = savingAtOnce(t, coach)
  const id = await as.mutation(api.trainings.create, { plan, name: 'A' })
  const add = (name: string, by = as) => by.mutation(api.exercises.create, { trainingId: id, fields: { ...RDL, name } })
  const rdl = await add('RDL')
  const dips = await add('Dipy')
  await as.mutation(api.endurance.update, { id, parts: RUN })

  /** The training's names in its order, with the endurance in its place. */
  const orderOf = ({ exercises, endurance, enduranceAt }: { exercises: { name: string }[]; endurance?: unknown; enduranceAt?: number }) => {
    const names = exercises.map(({ name }) => name)
    return endurance ? names.toSpliced(enduranceAt ?? names.length, 0, 'bieg') : names
  }
  const pageOf = async (who: typeof coach) => (await who.as.query(api.trainings.ofClient, { clientId, ...WEEK }))!
  const seen = async () => orderOf((await pageOf(client)).trainings[0]!)
  const planned = async () => orderOf((await pageOf(coach)).trainings[0]!)
  const waits = async () => (await pageOf(coach)).unsaved !== null
  const move = (who: typeof coach, order: (Id<'exercises'> | 'endurance')[]) => who.as.mutation(api.trainings.reorder, { id, order })
  const save = () => coach.as.mutation(api.savedPlans.save, plan)
  const setParts = (parts: Part[] | null) => coach.as.mutation(api.endurance.update, { id, parts })
  return { t, coach, client, clientId, plan, id, add, rdl, dips, orderOf, seen, planned, waits, move, save, setParts, as }
}

describe('the place of the endurance in a strength training', () => {
  it('is after every exercise, also those added later, while nobody has moved it', async () => {
    const { add, seen, move, client, rdl, dips } = await setup()
    expect(await seen()).toEqual(['RDL', 'Dipy', 'bieg'])
    // Only the exercises were moved.
    await move(client, [dips, rdl, 'endurance'])
    await add('Plank')
    expect(await seen()).toEqual(['Dipy', 'RDL', 'Plank', 'bieg'])
  })

  it('can be any, and is the same for the client and the coach; what is added later comes last', async () => {
    const { add, seen, planned, move, client, rdl, dips } = await setup()
    await move(client, ['endurance', rdl, dips])
    expect(await seen()).toEqual(['bieg', 'RDL', 'Dipy'])
    await move(client, [rdl, 'endurance', dips])
    await add('Plank')
    expect(await seen()).toEqual(['RDL', 'bieg', 'Dipy', 'Plank'])
    expect(await planned()).toEqual(await seen())
  })

  it('stays when the app from before it could be moved puts the exercises in another order', async () => {
    const { seen, move, client, rdl, dips } = await setup()
    await move(client, [rdl, 'endurance', dips])
    await move(client, [dips, rdl])
    expect(await seen()).toEqual(['Dipy', 'bieg', 'RDL'])
  })

  it('is there once, and only where there is endurance', async () => {
    const { move, client, rdl, dips, setParts, save } = await setup()
    await expect(move(client, ['endurance', rdl, dips, 'endurance'])).rejects.toThrow('OTHER_EXERCISES')
    await expect(move(client, ['endurance', rdl])).rejects.toThrow('OTHER_EXERCISES')
    await setParts(null)
    await save()
    await expect(move(client, ['endurance', rdl, dips])).rejects.toThrow('OTHER_EXERCISES')
  })

  it('waits for the coach to save the plan, and nothing waits once it is back', async () => {
    const { seen, planned, waits, move, coach, save, rdl, dips } = await setup()
    await move(coach, [rdl, 'endurance', dips])
    expect(await seen()).toEqual(['RDL', 'Dipy', 'bieg'])
    expect(await planned()).toEqual(['RDL', 'bieg', 'Dipy'])
    await move(coach, [rdl, dips, 'endurance'])
    expect(await waits()).toBe(false)

    await move(coach, ['endurance', rdl, dips])
    await save()
    expect(await seen()).toEqual(['bieg', 'RDL', 'Dipy'])
    // Back to the end is a change too, now that it is first.
    await move(coach, [rdl, dips, 'endurance'])
    expect(await seen()).toEqual(['bieg', 'RDL', 'Dipy'])
    await save()
    expect(await seen()).toEqual(['RDL', 'Dipy', 'bieg'])
  })

  it('is the end again for one added after another was taken out', async () => {
    const { seen, planned, setParts, move, coach, save, rdl, dips } = await setup()
    await move(coach, ['endurance', rdl, dips])
    await save()
    await setParts(null)
    expect(await planned()).toEqual(['RDL', 'Dipy'])
    await setParts(RUN)
    expect(await planned()).toEqual(['RDL', 'Dipy', 'bieg'])
    expect(await seen()).toEqual(['bieg', 'RDL', 'Dipy'])
    await save()
    expect(await seen()).toEqual(['RDL', 'Dipy', 'bieg'])

    // The same when it was saved without any in between.
    await move(coach, ['endurance', rdl, dips])
    await setParts(null)
    await save()
    await setParts(RUN)
    await save()
    expect(await seen()).toEqual(['RDL', 'Dipy', 'bieg'])
  })

  it('is kept when it is changed, and in copies of the plan, which are changed at once', async () => {
    const { seen, orderOf, setParts, move, coach, clientId, save, rdl, dips } = await setup()
    await move(coach, [rdl, 'endurance', dips])
    await setParts([{ ...RUN[0]!, seconds: 1800 }])
    await save()
    expect(await seen()).toEqual(['RDL', 'bieg', 'Dipy'])

    const copyId = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'client', clientId } })
    const copy = async () => (await coach.as.query(api.programs.prepared, { id: copyId }))!.trainings[0]!
    expect(orderOf(await copy())).toEqual(['RDL', 'bieg', 'Dipy'])
    const { id, exercises: [first, second] } = await copy()
    await coach.as.mutation(api.trainings.reorder, { id, order: [first!.id, second!.id, 'endurance'] })
    expect(orderOf(await copy())).toEqual(['RDL', 'Dipy', 'bieg'])
    expect(await seen()).toEqual(['RDL', 'bieg', 'Dipy'])
  })
})
