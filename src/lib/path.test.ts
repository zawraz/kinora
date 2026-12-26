import { describe, expect, it } from 'vitest'
import { BODY, clientPath, MEASURE, MEASUREMENTS, measurementsShown, openedClient, openedRecordings, POINTS, recordingsPath, showsPoints, SIZES } from './path'

describe('the addresses of a client', () => {
  it('open About without a page, and each page by its own', () => {
    expect(clientPath('u2')).toBe('/clients/u2')
    expect(openedClient('/clients/u2')).toEqual({ id: 'u2', page: 'about' })
    for (const page of ['plan', 'comments', 'review', 'report', 'remarks', 'goals', 'visits', 'body', 'measurements'] as const) {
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

  it('open About when the page is unknown, and nothing without a client', () => {
    expect(openedClient('/clients/u2/')).toEqual({ id: 'u2', page: 'about' })
    expect(openedClient('/clients/u2/toString')).toEqual({ id: 'u2', page: 'about' })
    for (const path of ['/', '/clients/', '/clients', '/plans/p1']) expect(openedClient(path)).toBeNull()
  })
})
