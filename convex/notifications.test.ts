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
const PHONE = { endpoint: 'https://web.push.apple.com/phone', p256dh: 'p', auth: 'a', language: 'pl' as const }
const COMPUTER = { endpoint: 'https://fcm.googleapis.com/fcm/send/computer', p256dh: 'p2', auth: 'a2', language: 'en' as const }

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
    expect(await here(PHONE.endpoint)).toEqual({ publicKey: 'public', language: 'pl', hasWritten: false })
    expect(await here(COMPUTER.endpoint)).toMatchObject({ language: null })
    expect(await here()).toMatchObject({ language: null })
    await client.as.mutation(api.notifications.turnOn, { ...PHONE, language: 'en' })
    expect(await here(PHONE.endpoint)).toMatchObject({ language: 'en' })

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

  it('is offered none by a coach, signed out or where they are not set up', async () => {
    const { t, coach, here } = await setup()
    expect(await here(undefined, coach)).toBeNull()
    await expect(coach.as.mutation(api.notifications.turnOn, PHONE)).rejects.toThrow('NOT_A_CLIENT')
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
