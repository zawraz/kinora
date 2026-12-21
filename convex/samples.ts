import { v } from 'convex/values'
import type { Id } from './_generated/dataModel'
import { internalMutation } from './_generated/server'
import { activeClients } from './model/coachings'
import { addDays } from './model/dates'
import type { ExerciseFields, TrainingColor } from './model/trainings'

// Made-up data for trying the app during development. Internal, so only the project's own developers
// can run these: see "Training" in the README.

const SAMPLE_CLIENT = 'Marek Zieliński'

type Sample = Pick<ExerciseFields, 'name' | 'target' | 'bodyParts'> & {
  measure?: 'seconds'
  /** Its id in the library's dataset. */
  sourceId?: string
  /** Reps or seconds and kg, one entry a week, ending with the latest. */
  weeks: [amounts: number[], kg: number | null][]
}

const TRAININGS: { name: string; color: TrainingColor; daysAgo: number; exercises: Sample[] }[] = [
  {
    name: 'Trening A',
    color: 'a',
    daysAgo: 0,
    exercises: [
      { name: 'Trap Bar Squat', target: '6–10', bodyParts: ['quads', 'glutes', 'lowerBack'], weeks: [[[8, 8, 8], 40], [[10, 9, 8], 40], [[8, 8, 7], 45], [[10, 10, 9], 45], [[8, 7, 6], 50], [[8, 8, 6], 55]] },
      { name: 'Hantle na płasko', target: '6–10', bodyParts: ['chest', 'shoulders', 'triceps'], weeks: [[[10, 10, 9], 12], [[8, 8, 8], 14], [[10, 9, 8], 14], [[8, 8, 7], 16]] },
      { name: 'Krzesełko na palcach', target: '45–60', measure: 'seconds', bodyParts: ['quads', 'calves'], weeks: [[[40, 35, 30], null], [[45, 45, 40], null], [[60, 50, 45], null]] },
      { name: 'Wiosłowanie na lince', target: '6–10', bodyParts: ['lats', 'middleBack', 'biceps'], weeks: [] },
    ],
  },
  {
    name: 'Trening B',
    color: 'b',
    daysAgo: 4,
    exercises: [
      { name: 'RDL', sourceId: 'Romanian_Deadlift', target: '6–8', bodyParts: ['hamstrings', 'glutes', 'lowerBack'], weeks: [[[8, 8, 8], 50], [[8, 8, 7], 60], [[8, 8, 8], 60], [[6, 6, 6], 75], [[8, 7, 6], 80]] },
      { name: 'Dipy ze wspomaganiem', target: '6–10', bodyParts: ['chest', 'triceps'], weeks: [[[8, 7, 6], -30], [[10, 8, 8], -30], [[8, 8, 7], -22.5]] },
      { name: 'Kopenhaskie przywodzenie', target: '6–10', bodyParts: ['adductors'], weeks: [[[8, 8, 6], null], [[10, 9, 8], null]] },
    ],
  },
  {
    name: 'Trening C',
    color: 'c',
    daysAgo: 2,
    exercises: [
      { name: 'Hack squat', sourceId: 'Hack_Squat', target: '6–8', bodyParts: ['quads'], weeks: [[[8, 8, 6], 10]] },
      { name: 'Zgięcia boczne ze sztangą', target: '6–10', bodyParts: ['abs'], weeks: [[[10, 10, 8], 20], [[10, 10, 10], 20]] },
      { name: 'Psoas march', target: '6–10', bodyParts: ['abs'], weeks: [[[6, 6, 6], 8]] },
    ],
  },
]

/** Gives a coach a made-up client with a few weeks of training, ending on `today`. */
export const addClient = internalMutation({
  args: { coachId: v.id('users'), today: v.string() },
  returns: v.id('users'),
  handler: async (ctx, { coachId, today }): Promise<Id<'users'>> => {
    const clientId = await ctx.db.insert('users', { name: SAMPLE_CLIENT, role: 'client' })
    await ctx.db.insert('coachings', { coachId, clientId })
    for (const { name, color, daysAgo, exercises } of TRAININGS) {
      const trainingId = await ctx.db.insert('trainings', { clientId, name, color })
      for (const { weeks, measure = 'reps', sourceId, ...fields } of exercises) {
        const picked =
          sourceId === undefined
            ? null
            : await ctx.db
                .query('library')
                .withIndex('by_sourceId', (q) => q.eq('sourceId', sourceId))
                .unique()
        const exerciseId = await ctx.db.insert('exercises', {
          trainingId,
          ...fields,
          sets: 3,
          measure,
          note: '',
          libraryId: picked?._id,
        })
        for (const [index, [amounts, kg]] of weeks.entries()) {
          await ctx.db.insert('results', {
            clientId,
            exerciseId,
            date: addDays(today, -daysAgo - 7 * (weeks.length - 1 - index)),
            sets: amounts.map((amount) => ({ amount, kg })),
          })
        }
      }
    }
    return clientId
  },
})

/** Takes the made-up clients off a coach's list. */
export const removeClients = internalMutation({
  args: { coachId: v.id('users') },
  returns: v.null(),
  handler: async (ctx, { coachId }) => {
    for (const coaching of await activeClients(ctx, coachId, 200)) {
      // Only made-up users have no Google account, which is where everyone else's `isAdmin` comes from.
      const client = await ctx.db.get('users', coaching.clientId)
      if (client?.name === SAMPLE_CLIENT && client.isAdmin === undefined) {
        await ctx.db.patch('coachings', coaching._id, { endedAt: Date.now() })
      }
    }
    return null
  },
})
