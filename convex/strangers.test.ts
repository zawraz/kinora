import { ConvexError } from 'convex/values'
import { expect, it } from 'vitest'
import { api } from './_generated/api'
import type { Id } from './_generated/dataModel'
import type { Part } from './model/endurance'
import type { ExerciseFields } from './model/trainings'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

const DAY = '2026-12-14'
const RDL: ExerciseFields = { name: 'RDL', sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts: [] }
const PARTS: Part[] = [{ role: 'main', level: 'easy', seconds: 1200 }]
const SETS = [{ amount: 8, kg: 80 }]

type Caller = Pick<ReturnType<typeof setupTest>, 'mutation'>
/** What the server answers with, whether or not it is an error. */
const answerOf = async (answer: Promise<unknown>) => {
  try {
    return { answer: await answer }
  } catch (error) {
    // Its text has the place in the code, which only this test sees.
    return { code: error instanceof ConvexError ? error.data.code : String(error) }
  }
}

it('an id of someone else’s is answered like one that is gone, whatever is tried with it', async () => {
  const t = setupTest()
  const coach = savingAtOnce(t, await signInAs(t, { name: 'Ola', role: 'coach' }))
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  const clientId = client.userId
  const former = savingAtOnce(t, await signInAs(t, { role: 'coach' }))
  await t.run(async (ctx) => {
    await ctx.db.insert('coachings', { coachId: former.userId, clientId, endedAt: 1 })
    await ctx.db.insert('coachings', { coachId: coach.userId, clientId })
  })
  const plan = { clientId }
  const trainingId = await coach.as.mutation(api.trainings.create, { plan, name: 'A' })
  const exerciseId = await coach.as.mutation(api.exercises.create, { trainingId, fields: RDL })
  const result = await client.as.mutation(api.results.create, { exerciseId, date: DAY, sets: SETS })
  const endedTraining = await coach.as.mutation(api.trainings.create, { plan, name: 'B' })
  const inEnded = await coach.as.mutation(api.exercises.create, { trainingId: endedTraining, fields: RDL })
  const write = (about: { trainingId?: Id<'trainings'> }) => client.as.mutation(api.comments.create, { ...about, text: 'A' })
  const [fresh, read, general, ofEnded] = [await write({ trainingId }), await write({ trainingId }), await write({}), await write({ trainingId: endedTraining })]
  const reply = await coach.as.mutation(api.comments.reply, { to: read, text: 'B' })
  await coach.as.mutation(api.trainings.remove, { id: endedTraining })
  // One of a plan that is still being prepared.
  const template = await coach.as.mutation(api.programs.createTemplate, { name: 'X' })
  const prepared = await coach.as.mutation(api.trainings.create, { plan: { programId: template }, name: 'C' })
  const inPrepared = await coach.as.mutation(api.exercises.create, { trainingId: prepared, fields: RDL })

  const gone = await t.run(async (ctx) => {
    const training = await ctx.db.insert('trainings', { clientId, name: 'X', color: 'a' })
    const exercise = await ctx.db.insert('exercises', { trainingId: training, ...RDL })
    const ofGone = await ctx.db.insert('results', { clientId, exerciseId: exercise, date: DAY, sets: SETS })
    const comment = await ctx.db.insert('comments', { authorId: clientId, clientId, text: 'X' })
    await ctx.db.delete('trainings', training)
    await ctx.db.delete('exercises', exercise)
    await ctx.db.delete('results', ofGone)
    await ctx.db.delete('comments', comment)
    return { training, exercise, result: ofGone, comment }
  })

  const withTraining = (who: Caller, id: Id<'trainings'>) => ({
    rename: who.mutation(api.trainings.rename, { id, name: 'X' }),
    remove: who.mutation(api.trainings.remove, { id }),
    reorder: who.mutation(api.trainings.reorder, { id, order: [] }),
    complete: who.mutation(api.trainings.complete, { id, step: '1', date: DAY }),
    skip: who.mutation(api.trainings.skip, { id, step: '1', date: DAY }),
    addExercise: who.mutation(api.exercises.create, { trainingId: id, fields: RDL }),
    changeEndurance: who.mutation(api.endurance.update, { id, parts: PARTS }),
    saveEndurance: who.mutation(api.endurance.save, { id, step: '1', date: DAY, done: { planned: PARTS }, isComplete: false }),
    completeEndurance: who.mutation(api.endurance.save, { id, step: '1', date: DAY, done: { planned: PARTS }, isComplete: true }),
    comment: who.mutation(api.comments.create, { trainingId: id, text: 'X' }),
  })
  const withExercise = (who: Caller, id: Id<'exercises'>) => ({
    change: who.mutation(api.exercises.update, { id, fields: RDL }),
    remove: who.mutation(api.exercises.remove, { id }),
    addResult: who.mutation(api.results.create, { exerciseId: id, date: DAY, sets: SETS }),
  })
  const withResult = (who: Caller, id: Id<'results'>) => ({
    change: who.mutation(api.results.update, { id, date: DAY, sets: SETS }),
    remove: who.mutation(api.results.remove, { id }),
  })
  const withComment = (who: Caller, id: Id<'comments'>) => ({
    markRead: who.mutation(api.comments.markRead, { id }),
    settle: who.mutation(api.comments.settle, { id }),
    makeCurrent: who.mutation(api.comments.makeCurrent, { id }),
    reply: who.mutation(api.comments.reply, { to: id, text: 'X' }),
    change: who.mutation(api.comments.update, { id, text: 'X' }),
    remove: who.mutation(api.comments.remove, { id }),
  })
  const answersOf = async (tried: Record<string, Promise<unknown>>) =>
    Object.fromEntries(await Promise.all(Object.entries(tried).map(async ([what, answer]) => [what, await answerOf(answer)])))
  const everything = () =>
    t.run(async (ctx) => [
      await ctx.db.query('trainings').collect(),
      await ctx.db.query('exercises').collect(),
      await ctx.db.query('results').collect(),
      await ctx.db.query('comments').collect(),
      await ctx.db.query('enduranceResults').collect(),
      await ctx.db.query('completions').collect(),
    ])
  const before = await everything()

  const strangers = [former.as, (savingAtOnce(t, await signInAs(t, { role: 'coach' }))).as, (await signInAs(t, { role: 'client' })).as, t]
  for (const who of strangers) {
    const none = await answersOf(withTraining(who, gone.training))
    expect(none.rename).toEqual({ code: 'TRAINING_NOT_FOUND' })
    for (const id of [trainingId, endedTraining, prepared]) expect(await answersOf(withTraining(who, id))).toEqual(none)
    const noExercise = await answersOf(withExercise(who, gone.exercise))
    for (const id of [exerciseId, inEnded, inPrepared]) expect(await answersOf(withExercise(who, id))).toEqual(noExercise)
    expect(await answersOf(withResult(who, result))).toEqual(await answersOf(withResult(who, gone.result)))
    const noComment = await answersOf(withComment(who, gone.comment))
    for (const id of [fresh, read, general, ofEnded, reply]) expect(await answersOf(withComment(who, id))).toEqual(noComment)
  }
  expect(await everything()).toEqual(before)
})
