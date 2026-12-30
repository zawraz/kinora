import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { api } from './_generated/api'
import { addDays } from './model/dates'
import { cardAnswers, changesOf, dayAt, openWeek, problemsOf, type ReportAnswers } from './model/reports'
import { setupTest, signInAs } from './test.setup'

const ANSWERS: ReportAnswers = {
  wellbeing: 'good',
  recovery: 'mostly',
  sleepDuration: 7,
  sleepQuality: 'wokeUp',
  diet: 'smallDeviations',
  water: 2.5,
  digestion: 'fine',
}
/** 4 to 10 January 2027, Monday to Sunday. */
const WEEK = '2027-01-04'
/** Warsaw in winter. */
const WARSAW = 60

/** What time it is on the server, given as local time in Warsaw. */
const at = (local: string) => vi.setSystemTime(new Date(`${local}+01:00`))

/** The coach and the client met before that Sunday, because the test server's time never goes back. */
async function setup(now = '2027-01-10T19:15') {
  at('2027-01-08T12:00')
  const t = setupTest()
  const coach = await signInAs(t, { name: 'Ola', role: 'coach' })
  const client = await signInAs(t, { name: 'Marek', role: 'client' })
  await t.run((ctx) => ctx.db.insert('coachings', { coachId: coach.userId, clientId: client.userId, name: 'Marek Z.' }))
  const send = (changes: Partial<ReportAnswers> = {}, weekStart = WEEK, rest: { digestionDetails?: string; remark?: string } = {}) =>
    client.as.mutation(api.reports.save, { weekStart, utcOffset: WARSAW, answers: { ...ANSWERS, ...changes }, ...rest })
  at(now)
  return { t, coach, client, send }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
})
afterEach(() => vi.useRealTimers())

describe('the week a report is open for', () => {
  it.each([
    ['Saturday', '2027-01-09', null],
    ['Sunday', '2027-01-10', WEEK],
    ['Monday', '2027-01-11', WEEK],
    ['Wednesday', '2027-01-13', WEEK],
    ['Thursday', '2027-01-14', null],
    ['Friday', '2027-01-15', null],
    ['a Sunday at the turn of the year', '2027-01-03', '2026-12-28'],
  ])('on %s', (_, day, week) => expect(openWeek(day)).toBe(week))

  it('goes by the day where the person is', () => {
    const time = Date.parse('2027-01-10T00:30:00Z')
    expect(dayAt(time, 0)).toBe('2027-01-10')
    expect(dayAt(time, -300)).toBe('2027-01-09')
    expect(() => dayAt(time, 15 * 60)).toThrow('INVALID_UTC_OFFSET')
  })
})

describe('sending a report', () => {
  it.each([
    ['2027-01-09T23:59', false],
    ['2027-01-10T00:00', true],
    ['2027-01-13T23:59', true],
    ['2027-01-14T00:00', false],
  ])('at %s: open is %s', async (time, isOpen) => {
    const { client, send } = await setup()
    at(time)
    if (isOpen) await send()
    else await expect(send()).rejects.toThrow('REPORT_CLOSED')
    const page = await client.as.query(api.reports.ofClient, { clientId: client.userId })
    expect(page!.reports).toHaveLength(isOpen ? 1 : 0)
  })

  it.each([
    // New York, five hours behind UTC, where Sunday begins when it is already morning in UTC.
    ['before Sunday in New York', '2027-01-10T04:59Z', -300, WEEK, false],
    ['as Sunday begins in New York', '2027-01-10T05:00Z', -300, WEEK, true],
    ['at the end of Wednesday in New York', '2027-01-14T04:59Z', -300, WEEK, true],
    ['as Thursday begins in New York', '2027-01-14T05:00Z', -300, WEEK, false],
    // Warsaw goes over to summer time on Sunday 28 March, so that report is open an hour less.
    ['before the Sunday of the change', '2027-03-27T22:59Z', 60, '2027-03-22', false],
    ['as the Sunday of the change begins', '2027-03-27T23:00Z', 60, '2027-03-22', true],
    ['at the end of Wednesday in summer time', '2027-03-31T21:59Z', 120, '2027-03-22', true],
    ['as Thursday begins in summer time', '2027-03-31T22:00Z', 120, '2027-03-22', false],
  ])('%s', async (_, time, utcOffset, weekStart, isOpen) => {
    const { client } = await setup('2027-01-09T12:00')
    vi.setSystemTime(new Date(time))
    const sent = client.as.mutation(api.reports.save, { weekStart, utcOffset, answers: ANSWERS })
    if (isOpen) await sent
    else await expect(sent).rejects.toThrow('REPORT_CLOSED')
  })

  it('is refused for any other week, whatever the screen says', async () => {
    const { send } = await setup()
    for (const week of ['2026-12-28', '2027-01-11', '2027-01-05']) {
      await expect(send({}, week)).rejects.toThrow('REPORT_CLOSED')
    }
  })

  it('keeps one report a week, corrected as often as needed, with the day it was first sent', async () => {
    const { client, send } = await setup()
    await send({ digestion: 'someTrouble' }, WEEK, { digestionDetails: ' Wzdęcia ', remark: ' Mało snu ' })
    const page = () => client.as.query(api.reports.ofClient, { clientId: client.userId })
    expect((await page())!.reports).toEqual([
      {
        weekStart: WEEK,
        sentOn: '2027-01-10',
        sentAt: expect.closeTo(Date.parse('2027-01-10T18:15:00Z'), -2),
        answers: { ...ANSWERS, digestion: 'someTrouble' },
        digestionDetails: 'Wzdęcia',
        remark: 'Mało snu',
      },
    ])
    at('2027-01-12T08:00')
    // The details go away with the trouble they were about.
    await send({ wellbeing: 'bad' }, WEEK, { digestionDetails: 'Wzdęcia', remark: '' })
    expect((await page())!.reports).toMatchObject([
      { sentOn: '2027-01-10', answers: { wellbeing: 'bad', digestion: 'fine' }, digestionDetails: null, remark: null },
    ])
  })

  it('refuses numbers that can’t be', async () => {
    const { send } = await setup()
    for (const changes of [{ sleepDuration: 17 }, { sleepDuration: -1 }, { water: 11 }, { water: NaN }]) {
      await expect(send(changes)).rejects.toThrow('INVALID_ANSWER')
    }
    await expect(send({}, WEEK, { remark: 'a'.repeat(1001) })).rejects.toThrow('TOO_LONG')
  })

  it('is only for a client', async () => {
    const { t, coach } = await setup()
    const args = { weekStart: WEEK, utcOffset: WARSAW, answers: ANSWERS }
    await expect(coach.as.mutation(api.reports.save, args)).rejects.toThrow('NOT_YOUR_CLIENT')
    await expect(t.mutation(api.reports.save, args)).rejects.toThrow('NOT_SIGNED_IN')
  })
})

describe('what a client is to fill in', () => {
  it('starts the rulers at the numbers of the last report, however long ago', async () => {
    const { client, send } = await setup()
    const mine = (weekStart: string) => client.as.query(api.reports.mine, { weekStart })
    expect(await mine(WEEK)).toEqual({ report: null, last: null })
    await send({ sleepDuration: 6.5, water: 3 })
    expect(await mine(WEEK)).toMatchObject({ report: { answers: { sleepDuration: 6.5 } }, last: null })
    expect(await mine('2027-01-25')).toEqual({ report: null, last: { sleepDuration: 6.5, water: 3 } })
  })

  it('is nothing for a coach or someone signed out', async () => {
    const { t, coach } = await setup()
    expect(await coach.as.query(api.reports.mine, { weekStart: WEEK })).toBeNull()
    expect(await t.query(api.reports.mine, { weekStart: WEEK })).toBeNull()
  })
})

describe('reading reports', () => {
  it('is for the client and their current coach only', async () => {
    const { t, coach, client, send } = await setup()
    await send()
    const args = { clientId: client.userId }
    expect(await coach.as.query(api.reports.ofClient, args)).toMatchObject({ name: 'Marek Z.', reports: [{ weekStart: WEEK }] })
    expect(await client.as.query(api.reports.ofClient, args)).toMatchObject({ name: 'Marek', reports: [{ weekStart: WEEK }] })

    const stranger = await signInAs(t, { role: 'coach' })
    const other = await signInAs(t, { role: 'client' })
    await coach.as.mutation(api.coachings.end, args)
    for (const who of [stranger.as, other.as, coach.as, t]) {
      expect(await who.query(api.reports.ofClient, args)).toBeNull()
      expect(await who.query(api.reports.newest, { ...args, weekStart: WEEK })).toBeNull()
    }
    expect(await coach.as.query(api.reports.ofClient, { clientId: 'nope' })).toBeNull()
    // The client keeps them, and a new coach reads them all.
    expect((await client.as.query(api.reports.ofClient, args))!.reports).toHaveLength(1)
    await t.run((ctx) => ctx.db.insert('coachings', { coachId: stranger.userId, clientId: client.userId }))
    expect((await stranger.as.query(api.reports.ofClient, args))!.reports).toHaveLength(1)
  })

  it('gives them oldest first', async () => {
    const { coach, client, send } = await setup()
    await send()
    at('2027-01-17T10:00')
    await send({}, '2027-01-11')
    const page = await coach.as.query(api.reports.ofClient, { clientId: client.userId })
    expect(page!.reports.map(({ weekStart }) => weekStart)).toEqual([WEEK, '2027-01-11'])
  })

  it('tells the coach what got worse in the newest one, and never the client', async () => {
    const { coach, client, send } = await setup()
    const newest = (weekStart = WEEK) => coach.as.query(api.reports.newest, { clientId: client.userId, weekStart })
    expect(await newest()).toBeNull()
    await send()
    expect(await newest()).toEqual({ weekStart: WEEK, worse: [] })
    at('2027-01-17T10:00')
    await send({ wellbeing: 'soSo', sleepDuration: 6.5, water: 3 }, '2027-01-11')
    expect(await newest()).toEqual({ weekStart: '2027-01-11', worse: ['wellbeing', 'sleepDuration'] })
    expect(await client.as.query(api.reports.newest, { clientId: client.userId, weekStart: WEEK })).toBeNull()
    // Compared only with the week directly before.
    at('2027-01-31T10:00')
    await send({ wellbeing: 'bad' }, '2027-01-25')
    expect(await newest()).toEqual({ weekStart: '2027-01-25', worse: [] })
  })
})

it('compares every answer, more sleep and more water being better', () => {
  const worse: ReportAnswers = {
    wellbeing: 'soSo',
    recovery: 'partly',
    sleepDuration: 6.5,
    sleepQuality: 'insomnia',
    diet: 'largeDeviations',
    water: 2,
    digestion: 'someTrouble',
  }
  expect(new Set(Object.values(changesOf(worse, ANSWERS)))).toEqual(new Set(['worse']))
  expect(Object.keys(changesOf(worse, ANSWERS))).toHaveLength(7)
  expect(new Set(Object.values(changesOf(ANSWERS, worse)))).toEqual(new Set(['better']))
  expect(changesOf(ANSWERS, ANSWERS)).toEqual({})
})

describe('the two answers on a client’s card', () => {
  it.each([
    ['nothing changed', {}, ['wellbeing', 'recovery']],
    ['some only got better', { sleepDuration: 'better', diet: 'better' }, ['wellbeing', 'recovery']],
    ['one got worse', { diet: 'worse' }, ['diet', 'wellbeing']],
    ['wellbeing got worse', { wellbeing: 'worse' }, ['wellbeing', 'recovery']],
    ['recovery got worse', { recovery: 'worse' }, ['recovery', 'wellbeing']],
    ['exactly two got worse', { sleepQuality: 'worse', water: 'worse' }, ['sleepQuality', 'water']],
    ['recovery and a later one got worse', { diet: 'worse', recovery: 'worse' }, ['recovery', 'diet']],
    ['three got worse', { digestion: 'worse', water: 'worse', sleepDuration: 'worse' }, ['sleepDuration', 'water']],
  ] as const)('when %s', (_, changes, names) => expect(cardAnswers(ANSWERS, changes)).toEqual(names))

  it('are first those that got worse, then those still the worst there is', () => {
    const answers: ReportAnswers = { ...ANSWERS, diet: 'largeDeviations', recovery: 'notAtAll' }
    expect(cardAnswers(answers, {})).toEqual(['recovery', 'diet'])
    expect(cardAnswers(answers, { water: 'worse' })).toEqual(['water', 'recovery'])
  })
})

describe('a problem in a report', () => {
  const worst: ReportAnswers = {
    wellbeing: 'bad', recovery: 'notAtAll', sleepDuration: 0, sleepQuality: 'insomnia', diet: 'largeDeviations', water: 0, digestion: 'muchTrouble',
  }
  it('is an answer that stays the worst there is, but never a number that stays', () => {
    expect(problemsOf(worst, {})).toEqual(['wellbeing', 'recovery', 'sleepQuality', 'diet', 'digestion'])
    expect(problemsOf(ANSWERS, {})).toEqual([])
    expect(problemsOf({ ...ANSWERS, wellbeing: 'soSo' }, {})).toEqual([])
  })
  it('is one that got worse, a number too, and not one that got better', () => {
    expect(problemsOf(ANSWERS, { sleepDuration: 'worse', wellbeing: 'worse', diet: 'better' })).toEqual(['wellbeing', 'sleepDuration'])
  })
})

describe('the report on the coach’s cards', () => {
  /** What the coach's card says of the report, with the week that began on `monday` being this one. */
  async function cards(monday = WEEK) {
    const { t, coach, client } = await setup()
    const add = (weekStart: string, changes: Partial<ReportAnswers> = {}) =>
      t.run(async (ctx) => {
        const answers = { ...ANSWERS, ...changes }
        await ctx.db.insert('reports', { clientId: client.userId, weekStart, sentOn: weekStart, sentAt: 0, answers })
      })
    const worse = async () => await coach.as.query(api.reports.newest, { clientId: client.userId, weekStart: monday })
    const report = async () => (await coach.as.query(api.coachings.board, { weekStart: monday }))[0]!.report
    return { t, coach, client, add, report, worse }
  }

  it('is nothing before the first one', async () => {
    const { report } = await cards()
    expect(await report()).toBeNull()
  })

  it('has the newest answers, the worse ones first, beside the week before', async () => {
    const { add, report } = await cards()
    await add('2026-12-28')
    await add(WEEK, { wellbeing: 'great', diet: 'largeDeviations' })
    expect(await report()).toEqual({
      weekStart: WEEK,
      answers: { ...ANSWERS, wellbeing: 'great', diet: 'largeDeviations' },
      shown: [
        { name: 'diet', change: 'worse', isProblem: true },
        { name: 'wellbeing', change: 'better', isProblem: false },
      ],
    })
  })

  it('compares only with the week directly before', async () => {
    const { add, report } = await cards()
    await add('2026-12-21', { wellbeing: 'great' })
    await add(WEEK, { wellbeing: 'bad' })
    expect((await report())!.shown).toEqual([
      // Compared with nothing, it is a problem all the same: there is no worse answer.
      { name: 'wellbeing', change: null, isProblem: true },
      { name: 'recovery', change: null, isProblem: false },
    ])
  })

  // The board counts the week of Monday 18 January: a report's week may have ended 14 days before at most.
  it.each([
    ['2027-01-04', true],
    ['2026-12-28', false],
    ['2027-01-18', true],
  ])('shows the report of the week of %s: %s, and Contact counts it the same', async (week, isShown) => {
    const { coach, client, add, report, worse } = await cards('2027-01-18')
    await add(addDays(week, -7), { water: 9 })
    await add(week)
    expect((await report())?.weekStart ?? null).toBe(isShown ? week : null)
    expect(await worse()).toEqual(isShown ? { weekStart: week, worse: ['water'] } : null)
    // Its own page has it either way.
    expect((await coach.as.query(api.reports.ofClient, { clientId: client.userId }))!.reports.at(-1)!.weekStart).toBe(week)
  })

  it('has this week’s report already on its Sunday', async () => {
    const { coach, send } = await setup()
    await send()
    const [card] = await coach.as.query(api.coachings.board, { weekStart: WEEK })
    expect(card!.report!.weekStart).toBe(WEEK)
  })

  it('is only for the client’s coach: not for the client, a stranger or a former coach', async () => {
    const { t, coach, client, add, report } = await cards()
    await add(WEEK)
    expect(await report()).not.toBeNull()
    const other = await signInAs(t, { role: 'coach' })
    for (const as of [client.as, other.as]) expect(await as.query(api.coachings.board, { weekStart: WEEK })).toEqual([])
    await coach.as.mutation(api.coachings.end, { clientId: client.userId })
    expect(await coach.as.query(api.coachings.board, { weekStart: WEEK })).toEqual([])
  })
})
