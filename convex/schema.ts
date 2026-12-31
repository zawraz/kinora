import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'
import { vBillingPlanId } from './model/billingPlans'
import { vStoredBodyPart } from './model/bodyParts'
import { vBodyPlace } from './model/bodyPlaces'
import { vCycle } from './model/cycles'
import { vEffortScale } from './model/effort'
import { vDone, vPart } from './model/endurance'
import { vLibraryFields } from './model/library'
import { vLift, vMax } from './model/maxes'
import { vLanguage } from './model/notifications'
import { vOwnFields } from './model/ownExercises'
import { vReportAnswers } from './model/reports'
import { vRole } from './model/roles'
import { vPlanChange } from './model/planChanges'
import { vSizes } from './model/sizes'
import { vTestFields } from './model/ownTests'
import { vNumbers, vTestId } from './model/tests'
import { vUnsavedExercise, vUnsavedProgram, vUnsavedTraining } from './model/unsaved'
import { vEndedAt, vExerciseFields, vExerciseOrder, vOwnInPlan, vSet, vTrainingColor } from './model/trainings'
import { vVisitKind } from './model/visits'

const inTraining = {
  trainingId: v.id('trainings'),
  /** `UNSAVED` on one that waits for the coach to save the plan; see convex/model/unsaved.ts. */
  endedAt: v.optional(vEndedAt),
  unsaved: v.optional(vUnsavedExercise),
  /** The exercise this one goes on from, in an earlier plan of the same client: they share their results. */
  lineId: v.optional(v.id('exercises')),
}

export default defineSchema({
  // Google account ids and sessions live in the Convex Auth components. Someone who has deleted their
  // account has no row here, though what a coach wrote for their clients stays: see `authorOf` in
  // convex/model/users.ts.
  // **A new table needs its place in convex/model/deletions.ts**, or its rows outlive the account.
  users: defineTable({
    name: v.optional(v.string()),
    /** The first name in the Google account, renewed at every sign-in; missing when it has none. */
    firstName: v.optional(v.string()),
    /** Address of the Google account's picture, renewed at every sign-in. */
    picture: v.optional(v.string()),
    /** Chosen right after the first sign-in; missing until then. */
    role: v.optional(vRole),
    /** Admins can switch their role at any time. Checked at every sign-in; see ADMIN_EMAILS. */
    isAdmin: v.optional(v.boolean()),
    /** The scale a coach and their clients see effort in; missing until the coach chooses. */
    effortScale: v.optional(vEffortScale),
  }),

  // Who has a billing plan other than the default one. Ended rows stay as history; a user has at
  // most one row that has not ended.
  billingGrants: defineTable({
    userId: v.id('users'),
    planId: vBillingPlanId,
    endedAt: v.optional(v.number()),
  }).index('by_userId_and_endedAt', ['userId', 'endedAt']),

  // A coach's invitation, shared as a link and as a QR code. One per coach, for any number of
  // clients; a new code replaces the old one, which then stops working.
  invitations: defineTable({
    coachId: v.id('users'),
    code: v.string(),
  })
    .index('by_coachId', ['coachId'])
    .index('by_code', ['code']),

  // Who trains with whom. Ended rows stay as history; a client has at most one row that has not
  // ended.
  coachings: defineTable({
    coachId: v.id('users'),
    clientId: v.id('users'),
    endedAt: v.optional(v.number()),
    /** Where the coach put the client among the others; missing until they do. */
    position: v.optional(v.number()),
    /** The coach's own name for the client, which only the coach sees; missing until they give one. */
    name: v.optional(v.string()),
    /** When the client finished a plan with unsaved changes, in milliseconds, until the coach has read that. */
    lostChangesAt: v.optional(v.number()),
  })
    .index('by_coachId_and_endedAt', ['coachId', 'endedAt'])
    .index('by_clientId_and_endedAt', ['clientId', 'endedAt']),
  // A training plan over time: how often its trainings are repeated. `state` says what it is:
  // - `template`: a coach's own, for no client in particular;
  // - `draft`: being prepared for a client, who doesn't see it yet;
  // - `next`: confirmed, waiting for the client to finish the active one;
  // - `active`: what the client follows now;
  // - `ended`: the client's history.
  // A client has at most one that is active, one that is next and one draft.
  programs: defineTable({
    /** Missing on templates. */
    clientId: v.optional(v.id('users')),
    /** Who wrote it; missing when the client had no coach by the time the row was made. */
    coachId: v.optional(v.id('users')),
    state: v.union(
      v.literal('template'),
      v.literal('draft'),
      v.literal('next'),
      v.literal('active'),
      v.literal('ended'),
    ),
    name: v.optional(v.string()),
    cycle: vCycle,
    /** The day it became active; missing for a client's first plan, which has everything from the start. */
    startedOn: v.optional(v.string()),
    /** When another plan took its place, in milliseconds; missing on those that ended before this was saved. */
    endedAt: v.optional(v.number()),
    /** The plan this one is the next cycle of. */
    continues: v.optional(v.id('programs')),
    /** The day the first of these cycles became active. */
    seriesStartedOn: v.optional(v.string()),
    /**
     * The order of its trainings, when the coach moved them; missing ones (added later) follow by when
     * they were added. Each step of a periodized plan has its own trainings, all of them in one list.
     */
    trainingOrder: v.optional(v.array(v.id('trainings'))),
    /** On an active one, as long as the coach has changes to save; see convex/model/unsaved.ts. */
    unsaved: v.optional(vUnsavedProgram),
  })
    .index('by_clientId_and_state', ['clientId', 'state'])
    .index('by_coachId_and_state', ['coachId', 'state']),

  // The steps of a plan a client has been through: how many trainings they completed and skipped.
  // `finishedOn` is the day of the last one.
  finishedSteps: defineTable({
    clientId: v.id('users'),
    programId: v.id('programs'),
    step: v.string(),
    finishedOn: v.string(),
    completed: v.number(),
    skipped: v.number(),
    /** Missing until the coach has reviewed it. */
    reviewId: v.optional(v.id('reviews')),
    /** True until the client has seen the step's summary; missing on steps from before there were summaries. */
    isUnseen: v.optional(v.boolean()),
  })
    .index('by_programId', ['programId'])
    .index('by_clientId', ['clientId'])
    .index('by_clientId_and_isUnseen', ['clientId', 'isUnseen'])
    .index('by_clientId_and_reviewId', ['clientId', 'reviewId']),

  // What a coach told a client about their progress. The `text` may be empty: then all is well.
  reviews: defineTable({
    clientId: v.id('users'),
    coachId: v.id('users'),
    text: v.string(),
  }).index('by_clientId', ['clientId']),

  // What the coach changed in a plan the client had already begun, to tell them with the next review.
  planChanges: defineTable({
    clientId: v.id('users'),
    ...vPlanChange.fields,
    /** What was changed, so that changing it again adds nothing. */
    subject: v.string(),
    /** Missing until the client is told. */
    reviewId: v.optional(v.id('reviews')),
  }).index('by_clientId_and_reviewId', ['clientId', 'reviewId']),

  // What a coach changed in the plan a client follows, one for each time they saved it.
  savedPlans: defineTable({
    clientId: v.id('users'),
    coachId: v.id('users'),
    changes: v.array(vPlanChange),
  }).index('by_clientId', ['clientId']),

  // The trainings of a plan (A, B, C…), each with its exercises. Ended ones are no longer in the
  // plan; they stay, because results point at them. Without `programId` they are from before there
  // were programs; see convex/model/programs.ts.
  trainings: defineTable({
    /** Missing until the plan is active, so that nothing of it shows or counts before that. */
    clientId: v.optional(v.id('users')),
    programId: v.optional(v.id('programs')),
    name: v.string(),
    color: vTrainingColor,
    /** The step of a periodized plan it is for. In a simple cycle every step has all the trainings. */
    microcycle: v.optional(v.string()),
    /** `UNSAVED` on one that waits for the coach to save the plan; see convex/model/unsaved.ts. */
    endedAt: v.optional(vEndedAt),
    unsaved: v.optional(vUnsavedTraining),
    /**
     * The order of its exercises, when someone moved them; missing ones (added later) follow by when
     * they were added. The client may change it too. It has `ENDURANCE` only where that isn't last.
     */
    exerciseOrder: v.optional(vExerciseOrder),
    /** An endurance training has no exercises; missing on strength trainings. */
    kind: v.optional(v.literal('endurance')),
    /** The endurance in it: all of an endurance training, or a section among a strength training's exercises, the last unless it was moved. */
    parts: v.optional(v.array(vPart)),
    /** The training this one goes on from, of the same client: they share their endurance results. */
    lineId: v.optional(v.id('trainings')),
  })
    .index('by_clientId_and_kind', ['clientId', 'kind'])
    .index('by_programId_and_endedAt_and_microcycle', ['programId', 'endedAt', 'microcycle'])
    .index('by_clientId_and_programId_and_endedAt', ['clientId', 'programId', 'endedAt']),
  exercises: defineTable(
    v.union(
      vExerciseFields.omit('bodyParts').extend({ bodyParts: v.array(vStoredBodyPart), ...inTraining }),
      vOwnInPlan.extend(inTraining),
    ),
  )
    .index('by_trainingId_and_endedAt', ['trainingId', 'endedAt'])
    .index('by_lineId', ['lineId'])
    .index('by_ownId', ['ownId']),

  // Exercises to pick from, the same for every coach, from a public dataset; `sourceId` is the id
  // there. A training gets its own copy of the name and the body parts.
  library: defineTable(vLibraryFields).index('by_sourceId', ['sourceId']).index('by_name', ['name']),

  // Exercises a coach added, for their own clients only. Trainings point at them and have no copy, so
  // a change shows everywhere. Ended ones are deleted for everyone; they stay for their muscles,
  // which the results still count towards. Once the coach has deleted their account, there is no
  // `coachId`, and nothing but the muscles is theirs any more; see convex/model/deletions.ts.
  ownExercises: defineTable(
    vOwnFields.extend({ coachId: v.optional(v.id('users')), endedAt: v.optional(v.number()) }),
  ).index('by_coachId_and_endedAt', ['coachId', 'endedAt']),

  // The exercises a coach has marked to find them faster, from the library or their own.
  favorites: defineTable({
    coachId: v.id('users'),
    exerciseId: v.union(v.id('library'), v.id('ownExercises')),
  }).index('by_coachId_and_exerciseId', ['coachId', 'exerciseId']),

  // What a client did of one exercise on one day, `YYYY-MM-DD`. `clientId` repeats the training's,
  // to find everything done in a week.
  results: defineTable({
    clientId: v.id('users'),
    exerciseId: v.id('exercises'),
    /** The exercise's own `lineId`. */
    lineId: v.optional(v.id('exercises')),
    date: v.string(),
    sets: v.array(vSet),
  })
    .index('by_exerciseId_and_date', ['exerciseId', 'date'])
    .index('by_clientId_and_lineId_and_date', ['clientId', 'lineId', 'date'])
    .index('by_clientId_and_date', ['clientId', 'date'])
    // In the order they were entered.
    .index('by_clientId', ['clientId']),

  // What a client did of a training's endurance on one day of a step, `YYYY-MM-DD`: one row for each.
  // The next step may begin on the same day, with the same training, so the day alone won't do.
  enduranceResults: defineTable({
    clientId: v.id('users'),
    trainingId: v.id('trainings'),
    /** The first training of the line that one is in, itself when there is no other. */
    lineId: v.id('trainings'),
    /** Missing when the step had left the plan by the time it was saved. */
    step: v.optional(v.string()),
    date: v.string(),
    /** Whether it was at the end of a strength training. */
    isSection: v.boolean(),
    ...vDone.fields,
  })
    .index('by_trainingId_and_step_and_date', ['trainingId', 'step', 'date'])
    .index('by_clientId_and_lineId_and_date', ['clientId', 'lineId', 'date'])
    .index('by_clientId_and_isSection_and_date', ['clientId', 'isSection', 'date'])
    .index('by_clientId_and_date', ['clientId', 'date']),

  // Which trainings a client completed or skipped in a step of their plan, and on what day,
  // `YYYY-MM-DD`. Results alone don't say it: an interrupted training has some too. One for each
  // training in a step.
  completions: defineTable({
    clientId: v.id('users'),
    trainingId: v.id('trainings'),
    /** Missing on what was completed before there were programs. */
    programId: v.optional(v.id('programs')),
    step: v.optional(v.string()),
    isSkipped: v.optional(v.boolean()),
    date: v.string(),
  })
    .index('by_programId_and_step', ['programId', 'step'])
    .index('by_clientId_and_date', ['clientId', 'date']),

  // What a client left out of one training in a step of their plan: exercises, or the endurance among
  // them. One row for a training in a step, and none before the first skip. Doing a set of a skipped
  // exercise takes it off.
  skippedItems: defineTable({
    clientId: v.id('users'),
    trainingId: v.id('trainings'),
    step: v.string(),
    /** Each once, so there are never many more than a training has exercises. */
    items: vExerciseOrder,
  })
    .index('by_trainingId_and_step', ['trainingId', 'step'])
    .index('by_clientId', ['clientId']),

  // What a client writes about an exercise, about the whole training when there is no `exerciseId`,
  // or about nothing in particular when there is no `trainingId` either. The coach's answers have
  // `replyTo`, the comment they are about. `convex/model/comments.ts` says which are new, current
  // and settled.
  comments: defineTable({
    trainingId: v.optional(v.id('trainings')),
    exerciseId: v.optional(v.id('exercises')),
    /** Whose it is, only on a general one and its replies; the others are the training's client's. */
    clientId: v.optional(v.id('users')),
    replyTo: v.optional(v.id('comments')),
    authorId: v.id('users'),
    text: v.string(),
    /** The client, on what they wrote until the coach replies or marks it as read. */
    newFrom: v.optional(v.id('users')),
    /** When the coach or the client marked a client's comment as settled, in milliseconds; missing until then. */
    settledAt: v.optional(v.number()),
    /** Only on a settled one that was new until then and that the coach hasn't answered since: it is new again once current. */
    wasNew: v.optional(v.literal(true)),
  })
    .index('by_trainingId_and_exerciseId_and_replyTo', ['trainingId', 'exerciseId', 'replyTo'])
    .index('by_clientId', ['clientId'])
    .index('by_newFrom', ['newFrom'])
    .index('by_newFrom_and_clientId', ['newFrom', 'clientId'])
    .index('by_authorId_and_replyTo_and_newFrom_and_clientId', ['authorId', 'replyTo', 'newFrom', 'clientId'])
    .index('by_authorId_and_replyTo_and_settledAt', ['authorId', 'replyTo', 'settledAt']),

  // The phones and computers where someone turned notifications on. The browser there gave the address
  // to send them to and the keys to encrypt them with.
  pushDevices: defineTable({
    userId: v.id('users'),
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    /** The language of the app there. */
    language: vLanguage,
    /** How many minutes the clock there is ahead of UTC, as of the last time the app was open. */
    utcOffset: v.number(),
  })
    .index('by_userId', ['userId'])
    .index('by_endpoint', ['endpoint'])
    .index('by_utcOffset', ['utcOffset']),

  // What a client said about their week, one for each. `weekStart` is its Monday, `YYYY-MM-DD`.
  reports: defineTable({
    clientId: v.id('users'),
    weekStart: v.string(),
    /** The day and the moment it was first sent; correcting it doesn't move them. */
    sentOn: v.string(),
    sentAt: v.number(),
    answers: vReportAnswers,
    /** What was wrong with the digestion; only when it wasn't fine. */
    digestionDetails: v.optional(v.string()),
    /** Anything else about the week. */
    remark: v.optional(v.string()),
  }).index('by_clientId_and_weekStart', ['clientId', 'weekStart']),

  // What a client is working towards, written by their coach. The days are the coach's, `YYYY-MM-DD`.
  // One that no longer matters is deleted.
  goals: defineTable({
    clientId: v.id('users'),
    text: v.string(),
    addedOn: v.string(),
    /** The day it was ticked off as reached, and the moment, which sorts them; both missing on current ones. */
    reachedOn: v.optional(v.string()),
    reachedAt: v.optional(v.number()),
  }).index('by_clientId_and_reachedAt', ['clientId', 'reachedAt']),

  // What a coach did with a client at one consultation or massage. A private one, and `next` of any,
  // are only for the coach who wrote them: `convex/visits.ts` never sends the client either.
  visits: defineTable({
    clientId: v.id('users'),
    /** Who wrote it. */
    coachId: v.id('users'),
    /** The day it took place, `YYYY-MM-DD`. */
    date: v.string(),
    kind: vVisitKind,
    /** What was done. */
    done: v.string(),
    /** For next time; missing when there is nothing. */
    next: v.optional(v.string()),
    /** Whether the client sees it. */
    isPublic: v.boolean(),
  })
    .index('by_coachId_and_clientId_and_date', ['coachId', 'clientId', 'date'])
    .index('by_clientId_and_isPublic_and_date', ['clientId', 'isPublic', 'date'])
    // For deleting the coach's account.
    .index('by_coachId_and_isPublic_and_next', ['coachId', 'isPublic', 'next']),

  // Points on a client's body map, such as where something hurts. They are the client's: the client and
  // whoever coaches them now both see and change all of them. When one was added is its `_creationTime`.
  bodyPoints: defineTable({
    clientId: v.id('users'),
    /** Where it is; its name is worked out from it, by `spotOf` in model/bodyPlaces.ts. */
    place: vBodyPlace,
    note: v.string(),
    /** Who added it. It stays when someone else changes the point. */
    authorId: v.id('users'),
    /** When it stopped being current, in milliseconds, which sorts the earlier ones; missing on current ones. */
    closedAt: v.optional(v.number()),
  }).index('by_clientId_and_closedAt', ['clientId', 'closedAt']),

  // A client's body weight, one entry a day at most: `convex/weights.ts` replaces the one that is there.
  weights: defineTable({
    clientId: v.id('users'),
    /** The day it is for, `YYYY-MM-DD`. */
    date: v.string(),
    /** In tenths of a kilogram, whole, so that it stays exact. */
    tenths: v.number(),
    /** Who entered it, or replaced the one before. It stays when someone else corrects it. */
    authorId: v.id('users'),
  }).index('by_clientId_and_date', ['clientId', 'date']),

  // A client's circumferences, one entry a day at most, like the weight: `convex/sizes.ts`.
  sizes: defineTable({
    clientId: v.id('users'),
    /** The day they are for, `YYYY-MM-DD`. */
    date: v.string(),
    /** In tenths of a centimetre, whole. One that was skipped is missing; there is at least one. */
    tenths: vSizes,
    /** Who entered them, or replaced the ones before. It stays when someone else corrects them. */
    authorId: v.id('users'),
  }).index('by_clientId_and_date', ['clientId', 'date']),

  // A coach's own tests, to add to any of their clients: `convex/ownTests.ts`. No one else sees them.
  ownTests: defineTable({ coachId: v.id('users'), ...vTestFields.fields }).index('by_coachId', ['coachId']),

  // The copy of such a test a client has: `convex/clientTests.ts`. It is the client's, so it stays when the
  // coach changes, and it says nothing of the one it was made from, because neither follows the other.
  clientTests: defineTable({
    clientId: v.id('users'),
    ...vTestFields.fields,
    /** The coach who added it. */
    authorId: v.id('users'),
    /** When a coach took it off the client, in milliseconds. Its results stay, and it can come back with them. */
    takenOffAt: v.optional(v.number()),
  }).index('by_clientId_and_takenOffAt', ['clientId', 'takenOffAt']),

  // Results of a client's tests, one a day of each test at most: `convex/tests.ts`. The pace and speed that
  // can be worked out are not here; `convex/model/tests.ts` says what each test measures.
  testResults: defineTable({
    clientId: v.id('users'),
    test: vTestId,
    /** The day it was done, `YYYY-MM-DD`. */
    date: v.string(),
    numbers: vNumbers,
    /** Who entered it, or replaced the one before. It stays when someone else corrects it. */
    authorId: v.id('users'),
  })
    .index('by_clientId_and_test_and_date', ['clientId', 'test', 'date']),

  // Which exercises a client's most is tested in, chosen by their coach, in order: `convex/maxes.ts`. One
  // for each client, and the client's, so it stays when the coach changes. Without a row, or with an empty
  // list, the client has no such test.
  maxTests: defineTable({
    clientId: v.id('users'),
    /** How to do it in the coach's words; missing for the app's own, which is in each person's language. */
    how: v.optional(v.string()),
    exercises: v.array(vLift),
  }).index('by_clientId', ['clientId']),

  // The most a client could lift on a day, one entry a day at most, like the sizes.
  maxResults: defineTable({
    clientId: v.id('users'),
    /** The day it was tested, `YYYY-MM-DD`. */
    date: v.string(),
    /** At least one, also of exercises that are off the list by now. One that was skipped is missing. */
    maxes: v.array(vMax),
    /** Who entered them, or replaced the ones before. It stays when someone else corrects them. */
    authorId: v.id('users'),
  }).index('by_clientId_and_date', ['clientId', 'date']),

  // Videos a client sent of themselves doing an exercise. When one was sent is its `_creationTime`; 30
  // days later `convex/crons.ts` deletes it with its file. The rules are in model/recordings.ts.
  //
  // The only table with files. Another job deletes every file that is in no recording, so a new table
  // with files has to be added to `isFileUsed` there first.
  recordings: defineTable({
    clientId: v.id('users'),
    /** The one it was sent from. */
    exerciseId: v.id('exercises'),
    /** The first exercise of the line that one is in, itself when there is no other: all of them show it. */
    lineId: v.id('exercises'),
    storageId: v.id('_storage'),
    /** The file's size in bytes; missing on those from before it was saved here. */
    size: v.optional(v.number()),
    /** How long it is, as the client's browser says; missing when it couldn't tell. */
    seconds: v.optional(v.number()),
    /** What the client asks their coach; missing when they ask nothing. */
    question: v.optional(v.string()),
    answer: v.optional(v.object({ text: v.string(), authorId: v.id('users'), at: v.number() })),
    /** When a coach first played it, in milliseconds; missing while it is new. */
    watchedAt: v.optional(v.number()),
  })
    .index('by_clientId', ['clientId'])
    .index('by_clientId_and_lineId', ['clientId', 'lineId'])
    .index('by_clientId_and_watchedAt', ['clientId', 'watchedAt'])
    .index('by_storageId', ['storageId']),

  // How many bytes all recordings take together: one row, or none before the first change. It changes only
  // together with the recordings, by `countRecording` in convex/model/recordings.ts.
  recordingsSize: defineTable({ bytes: v.number() }),

  // A coach's notebook: things to do, about nobody in particular. Only the coach who wrote them ever
  // gets them. `tickedAt` is when it was ticked off, which sorts those; missing on open ones.
  notebookItems: defineTable({
    coachId: v.id('users'),
    text: v.string(),
    tickedAt: v.optional(v.number()),
    /** When it has to be done by, in milliseconds. Missing without a deadline. */
    dueAt: v.optional(v.number()),
    /** Whether the coach chose the hour of `dueAt`; otherwise it is noon. */
    hasHour: v.optional(v.boolean()),
    /** The moment of the last notification about it, so that none comes twice. */
    toldAt: v.optional(v.number()),
  }).index('by_coachId_and_tickedAt', ['coachId', 'tickedAt']),

  // Whose data is still to be deleted, after they deleted their account: `convex/model/deletions.ts`. The
  // user is gone already. The row goes with the last of the data.
  deletions: defineTable({
    userId: v.id('users'),
    /** When the last step was, in milliseconds; a job goes on with one that stopped. */
    steppedAt: v.number(),
  })
    .index('by_userId', ['userId'])
    .index('by_steppedAt', ['steppedAt']),

  // The sessions a deleted account had, for `accounts.deletedHere`. The hourly job deletes
  // those older than an hour, so they are there for two at most, unless a run fails.
  endedSessions: defineTable({ sessionId: v.string(), userId: v.id('users') }).index('by_sessionId', ['sessionId']),
})
