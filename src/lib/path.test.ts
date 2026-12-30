import { describe, expect, it } from 'vitest'
import { BODY, clientPath, endurancePath, enduranceStart, isMainScreen, MEASURE, MEASUREMENTS, measurementsShown, openedClient, openedComment, openedEndurance, openedRecordings, planId, planPath, POINTS, recordingsPath, showsPoints, SIZES, TESTS, testTimerPath, timedTest, timerPath } from './path'

describe('the addresses of a client', () => {
  it('open About without a page, and each page by its own', () => {
    expect(clientPath('u2')).toBe('/clients/u2')
    expect(openedClient('/clients/u2')).toEqual({ id: 'u2', page: 'about' })
    for (const page of ['plan', 'comments', 'review', 'report', 'remarks', 'goals', 'visits', 'body', 'measurements', 'tests'] as const) {
      expect(clientPath('u2', page)).toBe(`/clients/u2/${page}`)
      expect(openedClient(`/clients/u2/${page}`)).toEqual({ id: 'u2', page })
    }
  })

  it('of the body map also say whether it shows the points', () => {
    for (const path of [BODY, clientPath('u2', 'body')]) {
      expect(showsPoints(path)).toBe(false)
      expect(showsPoints(path + POINTS)).toBe(true)
    }
    expect(openedClient(clientPath('u2', 'body') + POINTS)).toEqual({ id: 'u2', page: 'body' })
  })

  it('of the measurements also say which of them it shows', () => {
    for (const path of [MEASUREMENTS, clientPath('u2', 'measurements')]) {
      expect(measurementsShown(path)).toBe('weight')
      expect(measurementsShown(path + SIZES)).toBe('sizes')
      expect(measurementsShown(path + MEASURE)).toBe('measure')
    }
    for (const part of [SIZES, MEASURE]) {
      expect(openedClient(clientPath('u2', 'measurements') + part)).toEqual({ id: 'u2', page: 'measurements' })
    }
  })

  it('of the plan can open the recordings of an exercise, in its week', () => {
    for (const [step, opened] of [[null, { exerciseId: 'e1' }], ['3', { exerciseId: 'e1', step: '3' }]] as const) {
      const path = recordingsPath('u2', 'e1', step)
      expect(openedRecordings(path)).toEqual(opened)
      expect(openedClient(path)).toEqual({ id: 'u2', page: 'plan' })
    }
    for (const path of ['/', clientPath('u2'), clientPath('u2', 'plan'), clientPath('u2', 'body') + POINTS]) {
      expect(openedRecordings(path)).toBeNull()
    }
  })

  it('of endurance work for a client and for a prepared plan, and keep what a new one starts with', () => {
    const start = { step: 'm1-2', name: 'Bieg & rower', isCopy: true }
    const [path, search] = endurancePath({ clientId: 'u2' }, start).split('?')
    expect(openedEndurance(path!)).toEqual({ trainingId: null, isDone: false })
    expect(openedClient(path!)).toEqual({ id: 'u2', page: 'endurance' })
    expect(enduranceStart(search)).toEqual(start)

    const [done] = endurancePath({ programId: 'p1' }, {}, { id: 't1', isDone: true }).split('?')
    expect(openedEndurance(done!)).toEqual({ trainingId: 't1', isDone: true })
    expect(planId(done!)).toBe('p1')
    expect(planId(planPath('p1'))).toBe('p1')
    for (const path of ['/', clientPath('u2', 'plan'), planPath('p1'), '/trainings/t1']) expect(openedEndurance(path)).toBeNull()
  })

  it('open About when the page is unknown, and nothing without a client', () => {
    expect(openedClient('/clients/u2/')).toEqual({ id: 'u2', page: 'about' })
    expect(openedClient('/clients/u2/toString')).toEqual({ id: 'u2', page: 'about' })
    for (const path of ['/', '/clients/', '/clients', '/plans/p1']) expect(openedClient(path)).toBeNull()
  })
})

it('knows the comment that a notification opens, on the home screen', () => {
  expect(openedComment('/comments/c1')).toBe('c1')
  expect(isMainScreen('/comments/c1')).toBe(true)
  for (const path of ['/', '/comments/', '/remarks', '/clients/u2/comments']) expect(openedComment(path)).toBeNull()
})

it('knows the timer of a test, a client’s own and at the coach’s', () => {
  expect(timedTest(testTimerPath(TESTS, 'mas'))).toBe('mas')
  expect(timedTest(testTimerPath(clientPath('u2', 'tests'), 'threshold'))).toBe('threshold')
  expect(openedClient(testTimerPath(clientPath('u2', 'tests'), 'mas'))).toEqual({ id: 'u2', page: 'tests' })
  for (const path of [TESTS, clientPath('u2', 'tests'), timerPath('t1')]) expect(timedTest(path)).toBeNull()
})
