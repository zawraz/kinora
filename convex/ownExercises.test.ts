import { describe, expect, it } from 'vitest'
import { api, internal } from './_generated/api'
import type { OwnFields } from './model/ownExercises'
import { videoOf } from './model/videos'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

const WEEK = '2026-12-14'
const PRESS: OwnFields = {
  name: 'Landmine press',
  primary: ['shoulders'],
  secondary: ['triceps', 'shoulders'],
  equipment: 'barbell',
  mechanic: 'compound',
  force: 'push',
  level: 'beginner',
  category: 'strength',
  instructions: [' Stand. ', '', 'Press.'],
  images: ['https://example.test/a.jpg'],
  videos: ['https://youtu.be/dQw4w9WgXcQ?si=abc'],
}
const PLAN = { sets: 3, measure: 'reps' as const, target: '8', note: '' }
const DATASET = {
  sourceId: 'Squat',
  name: 'Squat',
  primary: ['quads' as const],
  secondary: [],
  equipment: 'barbell' as const,
  mechanic: 'compound' as const,
  force: 'push' as const,
  level: 'beginner' as const,
  category: 'strength' as const,
  instructions: [],
  images: [],
}

/** Two coaches with a client each; the first has an own exercise in their client's plan. */
async function setup() {
  const t = setupTest()
  const pair = async () => {
    const coach = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
    const client = await signInAs(t, { role: 'client' })
    await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId: client.userId }))
    const trainingId = await coach.as.mutation(api.trainings.create, { plan: { clientId: client.userId }, name: 'A' })
    return { coach, client, trainingId }
  }
  const mine = await pair()
  const other = await pair()
  const ownId = await mine.coach.as.mutation(api.ownExercises.create, { fields: PRESS })
  const exerciseId = await mine.coach.as.mutation(api.exercises.create, {
    trainingId: mine.trainingId,
    fields: { ...PLAN, ownId },
  })
  const page = async (as = mine.coach.as) =>
    (await as.query(api.trainings.ofClient, { clientId: mine.client.userId, weekStart: WEEK }))!
  const shown = async (as = mine.coach.as) => (await page(as)).trainings[0]!.exercises[0]!
  return { t, mine, other, ownId, exerciseId, page, shown }
}

describe('a coach’s own exercises', () => {
  it('are listed for that coach, tidied up', async () => {
    const { mine, ownId } = await setup()
    expect(await mine.coach.as.query(api.ownExercises.list)).toEqual([
      expect.objectContaining({ id: ownId, name: 'Landmine press', secondary: ['triceps'] }),
    ])
    expect(await mine.coach.as.query(api.ownExercises.get, { id: ownId })).toEqual({
      ...PRESS,
      secondary: ['triceps'],
      instructions: ['Stand.', 'Press.'],
      videos: ['https://www.youtube.com/watch?v=dQw4w9WgXcQ'],
    })
  })

  it('are seen by the coach and their clients only', async () => {
    const { t, mine, other, ownId, shown } = await setup()
    expect(await mine.client.as.query(api.ownExercises.get, { id: ownId })).toMatchObject({ name: 'Landmine press' })
    expect(await shown(mine.client.as)).toMatchObject({ name: 'Landmine press', ownId })
    for (const who of [other.coach.as, other.client.as, t]) {
      expect(await who.query(api.ownExercises.get, { id: ownId })).toBeNull()
      expect(await who.query(api.ownExercises.list)).toEqual([])
    }
    expect(await t.query(api.library.list)).toEqual([])

    const { as } = other.coach
    const attempts = [
      () => as.mutation(api.ownExercises.update, { id: ownId, fields: PRESS }),
      () => as.mutation(api.ownExercises.remove, { id: ownId }),
      () => as.mutation(api.favorites.set, { exerciseId: ownId, isFavorite: true }),
      () => as.mutation(api.exercises.create, { trainingId: other.trainingId, fields: { ...PLAN, ownId } }),
    ]
    for (const attempt of attempts) await expect(attempt()).rejects.toThrow('EXERCISE_NOT_FOUND')
    await expect(mine.client.as.mutation(api.ownExercises.create, { fields: PRESS })).rejects.toThrow('NOT_A_COACH')
    await expect(mine.client.as.mutation(api.ownExercises.remove, { id: ownId })).rejects.toThrow('NOT_A_COACH')
  })

  it('stay hidden from the client’s next coach', async () => {
    const { t, mine, other, ownId, page, shown } = await setup()
    await t.run(async (ctx) => {
      for (const { _id, clientId } of await ctx.db.query('coachings').take(10)) {
        if (clientId === mine.client.userId) await ctx.db.patch('coachings', _id, { endedAt: 1 })
      }
      await ctx.db.insert('coachings', { coachId: other.coach.userId, clientId: mine.client.userId })
    })
    for (const as of [other.coach.as, mine.client.as]) {
      expect(await shown(as)).toMatchObject({ name: '', bodyParts: [], missing: 'private' })
      expect(JSON.stringify(await page(as))).not.toContain('Landmine')
      expect(await as.query(api.ownExercises.get, { id: ownId })).toBeNull()
    }
  })

  it('change in every plan at once, and not in one training only', async () => {
    const { mine, ownId, exerciseId, shown } = await setup()
    await mine.coach.as.mutation(api.ownExercises.update, {
      id: ownId,
      fields: { ...PRESS, name: 'Press', primary: ['chest'], secondary: [] },
    })
    expect(await shown()).toMatchObject({ ...PLAN, name: 'Press', bodyParts: ['chest'] })
    await mine.coach.as.mutation(api.exercises.update, { id: exerciseId, fields: { ...PLAN, sets: 5, ownId } })
    expect(await shown()).toMatchObject({ sets: 5, name: 'Press' })
    await expect(
      mine.coach.as.mutation(api.exercises.update, { id: exerciseId, fields: { ...PLAN, name: 'X', bodyParts: [] } }),
    ).rejects.toThrow('OTHER_EXERCISE')
  })

  it('leave a card without a name when deleted, and results that still count', async () => {
    const { mine, ownId, exerciseId, page, shown } = await setup()
    const sets = [{ amount: 8, kg: 20 }]
    await mine.client.as.mutation(api.results.create, { exerciseId, date: WEEK, sets })
    await mine.coach.as.mutation(api.favorites.set, { exerciseId: ownId, isFavorite: true })
    const { week } = await page()
    await mine.coach.as.mutation(api.ownExercises.remove, { id: ownId })

    const exercise = await shown(mine.client.as)
    expect(exercise).toMatchObject({ name: '', bodyParts: [], missing: 'deleted', results: [{ sets }] })
    expect(exercise.ownId).toBeUndefined()
    expect((await page()).week).toEqual(week)
    expect(week.bodyParts.filter((each) => each.sets > 0).map(({ part }) => part)).toEqual(['shoulders', 'triceps'])
    expect(await mine.coach.as.query(api.ownExercises.get, { id: ownId })).toBeNull()
    expect(await mine.coach.as.query(api.ownExercises.list)).toEqual([])
    expect(await mine.coach.as.query(api.favorites.list)).toEqual([])
    // The card itself can still be taken out of the plan.
    await mine.coach.as.mutation(api.exercises.remove, { id: exerciseId })
    expect((await page()).week).toEqual(week)
  })

  it('refuse links that can’t be shown', async () => {
    const { mine } = await setup()
    const create = (fields: Partial<OwnFields>) =>
      mine.coach.as.mutation(api.ownExercises.create, { fields: { ...PRESS, ...fields } })
    await expect(create({ name: ' ' })).rejects.toThrow('NAME_MISSING')
    await expect(create({ images: ['javascript:alert(1)'] })).rejects.toThrow('INVALID_PICTURE')
    await expect(create({ videos: ['https://example.test/video'] })).rejects.toThrow('INVALID_VIDEO')
    await expect(create({ instructions: Array(21).fill('x') })).rejects.toThrow('TOO_MANY')
  })
})

it('keeps favorites per coach, through a new import of the dataset', async () => {
  const { t, mine, other, ownId } = await setup()
  await t.mutation(internal.library.save, { exercises: [DATASET] })
  const libraryId = (await t.query(api.library.list))[0]!.id
  const { as } = mine.coach
  await as.mutation(api.favorites.set, { exerciseId: libraryId, isFavorite: true })
  await as.mutation(api.favorites.set, { exerciseId: libraryId, isFavorite: true })
  await as.mutation(api.favorites.set, { exerciseId: ownId, isFavorite: true })
  const before = await as.query(api.ownExercises.get, { id: ownId })

  await t.mutation(internal.library.save, { exercises: [{ ...DATASET, level: 'expert' }] })
  expect((await as.query(api.favorites.list)).toSorted()).toEqual([libraryId, ownId].toSorted())
  expect(await as.query(api.ownExercises.get, { id: ownId })).toEqual(before)
  expect(await other.coach.as.query(api.favorites.list)).toEqual([])
  expect(await t.query(api.favorites.list)).toEqual([])

  await as.mutation(api.favorites.set, { exerciseId: libraryId, isFavorite: false })
  expect(await as.query(api.favorites.list)).toEqual([ownId])
  await expect(
    mine.client.as.mutation(api.favorites.set, { exerciseId: libraryId, isFavorite: true }),
  ).rejects.toThrow('NOT_A_COACH')
})

describe('links to videos', () => {
  it.each([
    ['https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'],
    ['https://youtube.com/shorts/dQw4w9WgXcQ?feature=share', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ'],
    ['https://www.tiktok.com/@some.one/video/7106594312292453675?lang=pl', 'https://www.tiktok.com/player/v1/7106594312292453675'],
    ['https://www.instagram.com/reel/C1a_b-2/?igsh=x', 'https://www.instagram.com/p/C1a_b-2/embed/'],
    ['https://www.instagram.com/some.one/p/C1a_b-2/', 'https://www.instagram.com/p/C1a_b-2/embed/'],
  ])('plays %s', (link, embedUrl) => {
    const video = videoOf(link)!
    expect(video.embedUrl).toBe(embedUrl)
    // What is saved means the same video.
    expect(videoOf(video.url)).toEqual(video)
  })

  it.each([
    'https://youtube.com.example.test/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com/@channel',
    'https://vm.tiktok.com/ZM123/',
    'https://www.instagram.com/someone/',
    'javascript:alert(1)',
    'dQw4w9WgXcQ',
  ])('refuses %s', (link) => expect(videoOf(link)).toBeNull())
})
