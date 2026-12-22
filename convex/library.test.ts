import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { api, internal } from './_generated/api'
import { setupTest, signInAs } from './test.setup'

const SIT_UP = {
  id: '3_4_Sit-Up',
  name: '3/4 Sit-Up',
  force: 'pull',
  level: 'beginner',
  mechanic: 'compound',
  equipment: 'body only',
  primaryMuscles: ['abdominals'],
  secondaryMuscles: ['lower back', 'middle back', 'neck'],
  instructions: ['Lie down on the floor.'],
  category: 'strength',
  images: ['3_4_Sit-Up/0.jpg'],
}
const SQUAT = { ...SIT_UP, id: 'Squat', name: 'Squat', primaryMuscles: ['quadriceps'], secondaryMuscles: [], images: [] }

let source: unknown[]
beforeEach(() => {
  source = [SQUAT, SIT_UP]
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify(source)))
})
afterEach(() => vi.unstubAllGlobals())

it('imports the dataset, with the app’s names for muscles and links to the pictures', async () => {
  const t = setupTest()
  expect(await t.action(internal.library.importAll)).toEqual({ total: 2, changed: 2 })
  const [sitUp, squat] = await t.query(api.library.list)
  expect(sitUp).toMatchObject({ name: '3/4 Sit-Up', primary: ['abs'], secondary: ['lowerBack', 'middleBack', 'neck'] })
  expect(squat).toMatchObject({ name: 'Squat', primary: ['quads'] })
  expect(await t.query(api.library.guide, { id: sitUp!.id })).toEqual({
    instructions: ['Lie down on the floor.'],
    images: [expect.stringMatching(/^https:\/\/raw\.githubusercontent\.com\/.+\/exercises\/3_4_Sit-Up\/0\.jpg$/)],
  })
})

it('can be imported again: only what changed is written, and ids stay', async () => {
  const t = setupTest()
  await t.action(internal.library.importAll)
  const before = await t.query(api.library.list)
  expect(await t.action(internal.library.importAll)).toEqual({ total: 2, changed: 0 })
  source = [{ ...SQUAT, level: 'expert' }, SIT_UP]
  expect(await t.action(internal.library.importAll)).toEqual({ total: 2, changed: 1 })
  expect(await t.query(api.library.list)).toEqual([before[0], { ...before[1], level: 'expert' }])
})

it('remembers where a training’s exercise was picked from', async () => {
  const t = setupTest()
  await t.action(internal.library.importAll)
  const libraryId = (await t.query(api.library.list))[1]!.id
  const coach = await signInAs(t, { role: 'coach' })
  const { userId: clientId } = await signInAs(t, { role: 'client' })
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const trainingId = await coach.as.mutation(api.trainings.create, { plan: { clientId }, name: 'A' })
  const fields = { name: 'Squat', sets: 3, measure: 'reps' as const, target: '', note: '', bodyParts: [], libraryId }
  await coach.as.mutation(api.exercises.create, { trainingId, fields })
  const page = await coach.as.query(api.trainings.ofClient, { clientId, weekStart: '2026-12-14' })
  expect(page!.trainings[0]!.exercises[0]).toMatchObject({ libraryId })
})
