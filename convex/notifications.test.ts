import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api, internal } from './_generated/api'
import type { Id } from './_generated/dataModel'
import type { ExerciseFields } from './model/trainings'
import { MAX_DEVICES, NOTIFICATIONS } from './model/notifications'
import { savingAtOnce, setupTest, signInAs } from './test.setup'

const service = vi.hoisted(() => ({ send: vi.fn() }))
vi.mock('web-push', () => ({ default: { sendNotification: service.send } }))

const RDL: ExerciseFields = { name: 'RDL', sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts: [] }
const DAY = '2026-12-14'
const PHONE = { endpoint: 'https://web.push.apple.com/phone', p256dh: 'p', auth: 'a', language: 'pl' as const, utcOffset: 60 }
const COMPUTER = { endpoint: 'https://fcm.googleapis.com/fcm/send/computer', p256dh: 'p2', auth: 'a2', language: 'en' as const, utcOffset: 60 }

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubEnv('VAPID_PUBLIC_KEY', 'public')
  vi.stubEnv('VAPID_PRIVATE_KEY', 'private')
  service.send.mockReset().mockResolvedValue({ statusCode: 201 })
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

/** A client with a plan of A with RDL, who has notifications on at a phone. Nothing in the plan waits. */
async function setup({ isOn = true } = {}) {
  const t = setupTest()
  const coach = await signInAs(t, { name: 'Ola', role: 'coach' })
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  const clientId = client.userId
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
  const { as: saving } = savingAtOnce(t, coach)
  const trainingId = await saving.mutation(api.trainings.create, { plan: { clientId }, name: 'A' })
  const exerciseId = await saving.mutation(api.exercises.create, { trainingId, fields: RDL })
  if (isOn) await client.as.mutation(api.notifications.turnOn, PHONE)
  /** Sends what is waiting, and tells what went out: to which address, and what about. */
  const sent = async () => {
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    const calls = service.send.mock.calls.map(([to, text]) => [to.endpoint, JSON.parse(text)] as const)
    service.send.mockClear()
    return calls
  }
  const comment = (about: { trainingId?: Id<'trainings'>; exerciseId?: Id<'exercises'> } = {}) => client.as.mutation(api.comments.create, { ...about, text: 'Boli' })
  const reply = (to: Id<'comments'>) => coach.as.mutation(api.comments.reply, { to, text: 'Odpocznij' })
  const here = (endpoint?: string, who = client) => who.as.query(api.notifications.here, { endpoint })
  return { t, coach, client, clientId, saving, trainingId, exerciseId, sent, comment, reply, here }
}

describe('a client is told, on each device where they turned it on,', () => {
  it('when the coach finishes a review', async () => {
    const { coach, client, clientId, sent } = await setup()
    await client.as.mutation(api.notifications.turnOn, COMPUTER)
    await coach.as.mutation(api.reviews.finish, { clientId, text: 'Tajne uwagi' })
    expect(await sent()).toEqual([
      [PHONE.endpoint, { ...NOTIFICATIONS.review.pl, language: 'pl', path: '/' }],
      [COMPUTER.endpoint, { ...NOTIFICATIONS.review.en, language: 'en', path: '/' }],
    ])
  })

  it('when the coach answers a comment, also a general one', async () => {
    const { comment, reply, sent, trainingId, exerciseId } = await setup()
    for (const about of [{ trainingId, exerciseId }, { trainingId }, {}]) {
      const id = await comment(about)
      expect(await sent()).toEqual([])
      await reply(id)
      expect(await sent()).toEqual([[PHONE.endpoint, { ...NOTIFICATIONS.reply.pl, language: 'pl', path: `/comments/${id}` }]])
    }
  })

  it('once when the coach saves a plan, however much was changed, and not before', async () => {
    const { coach, clientId, trainingId, sent } = await setup()
    await coach.as.mutation(api.trainings.rename, { id: trainingId, name: 'B' })
    await coach.as.mutation(api.exercises.create, { trainingId, fields: { ...RDL, name: 'Dipy' } })
    expect(await sent()).toEqual([])
    await coach.as.mutation(api.savedPlans.save, { clientId })
    expect(await sent()).toEqual([[PHONE.endpoint, { ...NOTIFICATIONS.plan.pl, language: 'pl', path: '/' }]])
    // Pressed twice.
    await coach.as.mutation(api.savedPlans.save, { clientId })
    expect(await sent()).toEqual([])
  })

  it('when they get a new plan now, but not of one that waits for the end of theirs', async () => {
    const { coach, clientId, sent } = await setup()
    const give = async (start: 'now' | 'after') => {
      const id = await coach.as.mutation(api.programs.prepare, { clientId, from: { kind: 'client', clientId } })
      expect(await sent()).toEqual([])
      await coach.as.mutation(api.programs.confirm, { id, start, today: DAY })
      return (await sent()).map(([, { title }]) => title)
    }
    expect(await give('now')).toEqual([NOTIFICATIONS.plan.pl.title])
    expect(await give('after')).toEqual([])
  })

  it('of their very first plan too', async () => {
    const t = setupTest()
    const coach = await signInAs(t, { role: 'coach' })
    const { userId: clientId, as } = await signInAs(t, { role: 'client' })
    await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId }))
    await as.mutation(api.notifications.turnOn, PHONE)
    await coach.as.mutation(api.trainings.create, { plan: { clientId }, name: 'A' })
    await coach.as.mutation(api.savedPlans.save, { clientId })
    await t.finishAllScheduledFunctions(vi.runAllTimers)
    expect(service.send).toHaveBeenCalledOnce()
  })

  it('and not once they turned it off', async () => {
    const { client, coach, clientId, sent } = await setup()
    await client.as.mutation(api.notifications.turnOff, { endpoint: PHONE.endpoint })
    await coach.as.mutation(api.reviews.finish, { clientId, text: '' })
    expect(await sent()).toEqual([])
  })
})

describe('a report that is due', () => {
  const ANSWERS = { wellbeing: 'good', recovery: 'mostly', sleepDuration: 7, sleepQuality: 'deep', diet: 'fullDiet', water: 2, digestion: 'fine' } as const
  const SUNDAY = '2026-12-20'
  type Setup = Awaited<ReturnType<typeof setup>>
  // The clock of a database only goes forward, so everything begins before that Sunday.
  beforeEach(() => void vi.setSystemTime(Date.parse('2026-12-15T09:00:00Z')))
  /** The job as it runs at a time in UTC, and whom it told. */
  const run = async ({ t, sent }: Setup, time: string) => {
    vi.setSystemTime(Date.parse(time))
    await t.mutation(internal.reports.tellDue, { cursor: null })
    return await sent()
  }
  const told = [[PHONE.endpoint, { ...NOTIFICATIONS.report.pl, language: 'pl', path: '/report' }]]

  it('is told of once, on Sunday at 18:00 by the client’s own clock', async () => {
    const all = await setup()
    // Every hour of ten days, a little late as a job can be.
    const times: string[] = []
    for (let hour = 0; hour < 240; hour++) {
      const time = new Date(Date.parse('2026-12-16T00:00:07Z') + hour * 60 * 60 * 1000).toISOString()
      const calls = await run(all, time)
      if (calls.length > 0) times.push(time.slice(0, 13))
      if (calls.length > 0) expect(calls).toEqual(told)
    }
    expect(times).toEqual([`${SUNDAY}T17`])
  })

  it.each([
    ['in Honolulu', -600, '2026-12-21T04:00:00Z'],
    ['in Auckland', 780, '2026-12-20T05:00:00Z'],
    ['on the first islands', 840, '2026-12-20T04:00:00Z'],
    ['furthest behind', -720, '2026-12-21T06:00:00Z'],
    ['in India, at the next full hour', 330, '2026-12-20T13:00:00Z'],
  ])('comes at that time %s too', async (_, utcOffset, time) => {
    const all = await setup()
    await all.client.as.mutation(api.notifications.turnOn, { ...PHONE, utcOffset })
    const at = (hours: number) => new Date(Date.parse(time) + hours * 60 * 60 * 1000).toISOString()
    expect(await run(all, at(-1))).toEqual([])
    expect(await run(all, time)).toEqual(told)
    expect(await run(all, at(1))).toEqual([])
  })

  it('is told of on each device by its own clock', async () => {
    const all = await setup()
    await all.client.as.mutation(api.notifications.turnOn, { ...COMPUTER, utcOffset: 0 })
    expect((await run(all, `${SUNDAY}T17:00:00Z`)).map(([to]) => to)).toEqual([PHONE.endpoint])
    expect((await run(all, `${SUNDAY}T18:00:00Z`)).map(([to]) => to)).toEqual([COMPUTER.endpoint])
  })

  it('isn’t once it is sent, though last week’s doesn’t count', async () => {
    const all = await setup()
    const send = (weekStart: string) =>
      all.t.run((ctx) => ctx.db.insert('reports', { clientId: all.clientId, weekStart, sentOn: SUNDAY, sentAt: 1, answers: ANSWERS }))
    await send('2026-12-07')
    expect(await run(all, `${SUNDAY}T17:00:00Z`)).toEqual(told)
    await send('2026-12-14')
    expect(await run(all, `${SUNDAY}T17:00:00Z`)).toEqual([])
  })

  it('isn’t without a coach, nor for someone who is a coach now', async () => {
    const all = await setup()
    const { t, clientId } = all
    await t.run((ctx) => ctx.db.patch('users', clientId, { role: 'coach' }))
    expect(await run(all, `${SUNDAY}T17:00:00Z`)).toEqual([])
    await t.run(async (ctx) => {
      await ctx.db.patch('users', clientId, { role: 'client' })
      for (const { _id } of await ctx.db.query('coachings').take(5)) await ctx.db.patch('coachings', _id, { endedAt: 1 })
    })
    expect(await run(all, `${SUNDAY}T17:00:00Z`)).toEqual([])
  })

  it('is told to everyone, however many there are', async () => {
    const all = await setup({ isOn: false })
    await all.t.run(async (ctx) => {
      for (let i = 0; i < 230; i++) {
        const userId = await ctx.db.insert('users', { role: 'client' })
        await ctx.db.insert('coachings', { coachId: all.coach.userId, clientId: userId })
        await ctx.db.insert('pushDevices', { ...PHONE, userId, endpoint: `${PHONE.endpoint}${i}` })
      }
    })
    const calls = await run(all, `${SUNDAY}T17:00:00Z`)
    expect(new Set(calls.map(([to]) => to)).size).toBe(230)
    expect(calls).toHaveLength(230)
  })
})

describe('a coach is told of a note', () => {
  const NOW = Date.parse('2026-12-15T09:00:00Z')
  const HOUR = 60 * 60 * 1000
  const DAY_LONG = 24 * HOUR
  const deadline = (at: number) => ({ at, hasHour: true })
  beforeEach(() => void vi.setSystemTime(NOW))
  async function withNotes() {
    const t = setupTest()
    const coach = await signInAs(t, { name: 'Ola', role: 'coach' })
    await coach.as.mutation(api.notifications.turnOn, PHONE)
    const add = (at?: number) => coach.as.mutation(api.notebook.create, { text: 'Tajna notatka', ...(at !== undefined && { deadline: deadline(at) }) })
    /** What comes until `time`, each with the moment it came at. */
    const until = async (time: number) => {
      const told: [number, string][] = []
      // The clock of a database goes ahead by a little with each change.
      vi.advanceTimersByTime(100)
      while (Date.now() < time) {
        vi.advanceTimersByTime(HOUR)
        // Reminders of the same moment run one after another, and each then schedules what it sends.
        for (let i = 0; i < 8; i++) {
          await t.finishInProgressScheduledFunctions()
          vi.advanceTimersByTime(5)
        }
        for (const [, text] of service.send.mock.calls) {
          expect(text).not.toContain('Tajna')
          expect(JSON.parse(text).path).toBe('/notes')
          told.push([Math.round((Date.now() - NOW) / HOUR), JSON.parse(text).title])
        }
        service.send.mockClear()
      }
      return told
    }
    return { t, coach, add, until }
  }
  const SOON = NOTIFICATIONS.noteSoon.pl.title, DUE = NOTIFICATIONS.noteDue.pl.title

  it('a day before its deadline and when it is due, and of one without a deadline never', async () => {
    const { add, until } = await withNotes()
    await add()
    await add(NOW + 50 * HOUR)
    expect(await until(NOW + 4 * DAY_LONG)).toEqual([[26, SOON], [50, DUE]])
  })

  it('only when it is due with less than a day left, and never of the past', async () => {
    const { add, until } = await withNotes()
    await add(NOW + 5 * HOUR)
    await add(NOW - 5 * HOUR)
    expect(await until(NOW + 2 * DAY_LONG)).toEqual([[5, DUE]])
  })

  it('by its new deadline once it is changed, and once when it gets the old one back', async () => {
    const { coach, add, until } = await withNotes()
    const id = await add(NOW + 50 * HOUR)
    const move = (at: number | null) => coach.as.mutation(api.notebook.update, { id, text: 'Tajna notatka', deadline: at === null ? null : deadline(at) })
    await move(NOW + 74 * HOUR)
    expect(await until(NOW + 48 * HOUR)).toEqual([])
    await move(null)
    await move(NOW + 74 * HOUR)
    expect(await until(NOW + 5 * DAY_LONG)).toEqual([[50, SOON], [74, DUE]])
  })

  it('not once it is ticked off, deleted or without its deadline, nor when they are no coach any more', async () => {
    const { t, coach, add, until } = await withNotes()
    const [ticked, deleted, freed] = [await add(NOW + 30 * HOUR), await add(NOW + 30 * HOUR), await add(NOW + 30 * HOUR)]
    await coach.as.mutation(api.notebook.setTicked, { id: ticked, isTicked: true })
    await coach.as.mutation(api.notebook.remove, { id: deleted })
    await coach.as.mutation(api.notebook.update, { id: freed, text: 'Tajna notatka', deadline: null })
    expect(await until(NOW + 28 * HOUR)).toEqual([])
    // Unticked in time, it counts again.
    await coach.as.mutation(api.notebook.setTicked, { id: ticked, isTicked: false })
    expect(await until(NOW + 31 * HOUR)).toEqual([[30, DUE]])
    await add(NOW + 40 * HOUR)
    await t.run((ctx) => ctx.db.patch('users', coach.userId, { role: 'client' }))
    expect(await until(NOW + 3 * DAY_LONG)).toEqual([])
  })
})

describe('sending', () => {
  it('forgets a device that takes no more, and keeps one that failed for now', async () => {
    const { t, client, coach, clientId, sent } = await setup()
    await client.as.mutation(api.notifications.turnOn, COMPUTER)
    const report = vi.spyOn(console, 'error').mockImplementation(() => {})
    service.send.mockImplementation(async ({ endpoint }) => {
      throw Object.assign(new Error('No'), { statusCode: endpoint === PHONE.endpoint ? 410 : 503 })
    })
    await coach.as.mutation(api.reviews.finish, { clientId, text: '' })
    await sent()
    const left = await t.query(internal.notifications.devices, { userId: clientId })
    expect(left.map(({ endpoint }) => endpoint)).toEqual([COMPUTER.endpoint])
    expect(report.mock.calls).toEqual([['A notification was not sent: 503']])
    report.mockRestore()
  })

  it('does nothing without the keys', async () => {
    const { coach, clientId, sent } = await setup()
    vi.stubEnv('VAPID_PRIVATE_KEY', '')
    await coach.as.mutation(api.reviews.finish, { clientId, text: '' })
    expect(await sent()).toEqual([])
  })
})

describe('a device', () => {
  it('knows whether they are on there, in which language, and for whom', async () => {
    const { t, client, here } = await setup()
    expect(await here(PHONE.endpoint)).toEqual({ publicKey: 'public', language: 'pl', utcOffset: 60, hasWritten: false })
    expect(await here(COMPUTER.endpoint)).toMatchObject({ language: null })
    expect(await here()).toMatchObject({ language: null })
    await client.as.mutation(api.notifications.turnOn, { ...PHONE, language: 'en' })
    expect(await here(PHONE.endpoint)).toMatchObject({ language: 'en' })

    await client.as.mutation(api.notifications.turnOn, { ...PHONE, language: 'en', utcOffset: 120 })
    expect(await here(PHONE.endpoint)).toMatchObject({ utcOffset: 120 })
    await expect(client.as.mutation(api.notifications.turnOn, { ...PHONE, utcOffset: 9999 })).rejects.toThrow('INVALID_UTC_OFFSET')

    // The next one to sign in there takes it over.
    const next = await signInAs(t, { role: 'client' })
    expect(await here(PHONE.endpoint, next)).toMatchObject({ language: null })
    await next.as.mutation(api.notifications.turnOff, { endpoint: PHONE.endpoint })
    expect(await here(PHONE.endpoint)).toMatchObject({ language: 'en' })
    await next.as.mutation(api.notifications.turnOn, PHONE)
    expect(await here(PHONE.endpoint)).toMatchObject({ language: null })
    expect(await here(PHONE.endpoint, next)).toMatchObject({ language: 'pl' })
  })

  it('is told that the client has written, whatever it was about and also once it is settled', async () => {
    const { client, comment, here } = await setup()
    const id = await comment()
    expect(await here()).toMatchObject({ hasWritten: true })
    await client.as.mutation(api.comments.settle, { id })
    expect(await here()).toMatchObject({ hasWritten: true })
  })

  it('can be a coach’s too', async () => {
    const { coach, here } = await setup({ isOn: false })
    expect(await here(undefined, coach)).toMatchObject({ language: null })
    await coach.as.mutation(api.notifications.turnOn, PHONE)
    expect(await here(PHONE.endpoint, coach)).toMatchObject({ language: 'pl' })
  })

  it('is offered none without a role, signed out or where they are not set up', async () => {
    const { t, here } = await setup()
    const nobody = await signInAs(t, { name: 'Jan' })
    expect(await nobody.as.query(api.notifications.here, {})).toBeNull()
    await expect(nobody.as.mutation(api.notifications.turnOn, PHONE)).rejects.toThrow('NO_ROLE')
    expect(await t.query(api.notifications.here, {})).toBeNull()
    await expect(t.mutation(api.notifications.turnOn, PHONE)).rejects.toThrow('NOT_SIGNED_IN')
    vi.stubEnv('VAPID_PUBLIC_KEY', '')
    expect(await here()).toBeNull()
  })

  it('has to be at a service that carries notifications', async () => {
    const { client } = await setup()
    for (const endpoint of [
      'http://fcm.googleapis.com/x', 'https://example.com/x', 'https://127.0.0.1/x', 'https://evilpush.apple.com.example.com/x', 'https://notpush.apple.com/x',
      'https://fcm.googleapis.com:8443/x', 'https://a@fcm.googleapis.com/x', 'x', `https://fcm.googleapis.com/${'x'.repeat(2000)}`,
    ]) {
      await expect(client.as.mutation(api.notifications.turnOn, { ...PHONE, endpoint })).rejects.toThrow('NOT_A_DEVICE')
    }
    for (const host of ['updates.push.services.mozilla.com', 'web.push.apple.com', 'wns2-par02p.notify.windows.com']) {
      await client.as.mutation(api.notifications.turnOn, { ...PHONE, endpoint: `https://${host}/x` })
    }
  })

  it('makes room for itself when there are too many', async () => {
    const { t, client, clientId } = await setup()
    for (let i = 1; i <= MAX_DEVICES; i++) await client.as.mutation(api.notifications.turnOn, { ...COMPUTER, endpoint: `${COMPUTER.endpoint}${i}` })
    const left = await t.query(internal.notifications.devices, { userId: clientId })
    expect(left).toHaveLength(MAX_DEVICES)
    expect(left.map(({ endpoint }) => endpoint)).not.toContain(PHONE.endpoint)
  })
})

describe('the place of an answered comment', () => {
  it('is its exercise or training, and none for a general one or once that has left the plan', async () => {
    const { t, client, coach, saving, trainingId, exerciseId, comment } = await setup()
    const placeOf = (id: string, who = client) => who.as.query(api.comments.placeOf, { id })
    const [aboutExercise, aboutTraining, general] = [await comment({ trainingId, exerciseId }), await comment({ trainingId }), await comment()]
    expect(await placeOf(aboutExercise)).toEqual({ trainingId, exerciseId, step: null })
    expect(await placeOf(aboutTraining)).toEqual({ trainingId, exerciseId: null, step: null })
    expect(await placeOf(general)).toBeNull()
    expect(await placeOf('nonsense')).toBeNull()
    expect(await placeOf(aboutExercise, coach)).toBeNull()
    expect(await placeOf(aboutExercise, await signInAs(t, { role: 'client' }))).toBeNull()
    await saving.mutation(api.exercises.remove, { id: exerciseId })
    expect(await placeOf(aboutExercise)).toBeNull()
  })
})
