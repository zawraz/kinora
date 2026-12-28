import { afterEach, describe, expect, it } from 'vitest'
import { SIDES } from '../../convex/model/bodyFigure'
import { isOnFigure, type BodyPlace } from '../../convex/model/bodyPlaces'
import { setLanguage } from '../i18n'
import { t } from '../test/t'
import { dayOf, formatPastDays } from './dates'
import { middleOf, newPointTitle, placeName, placeUnder, pointUnder, positionOf } from './points'

const front = (x: number, y: number): BodyPlace => ({ side: 'front', x, y })
const back = (x: number, y: number): BodyPlace => ({ side: 'back', x, y })
afterEach(async () => await setLanguage('pl'))

describe('the name of a place', () => {
  it.each([
    [front(58, 94), 'Right shoulder', 'Prawy bark'],
    [front(131, 308), 'Left knee', 'Lewe kolano'],
    [back(88, 176), 'Lower back, left', 'Dolny grzbiet, lewa strona'],
    [front(74, 206), 'Right hip, front', 'Prawe biodro, przód'],
    [front(105, 58), 'Neck, left', 'Szyja, lewa strona'],
    // A knee is the front of it until it is said to be the back.
    [back(131, 301), 'Right knee, back', 'Prawe kolano, tył'],
    [back(131, 270), 'Right thigh, back', 'Prawe udo, tył'],
    [back(131, 340), 'Right calf', 'Prawa łydka'],
    [front(100, 30), 'Head', 'Głowa'],
  ])('%o is %s', (place, english, polish) => {
    expect(placeName(place, t)).toBe(polish)
    void setLanguage('en')
    expect(placeName(place, t)).toBe(english)
  })

  it('is in the title of a new point', () => {
    expect(newPointTitle(front(66, 252), t)).toBe('Nowy punkt: prawe udo, przód')
    void setLanguage('en')
    expect(newPointTitle(front(66, 252), t)).toBe('New point: right thigh, front')
  })
})

describe('a tap on the figure', () => {
  // Drawn at twice its own units, away from the corner of the window.
  const box = { left: 50, top: 30, width: 312, height: 804 }
  const tap = (x: number, y: number) => ({ clientX: 50 + (x - 22) * 2, clientY: 30 + (y - 4) * 2 })

  it('is the same place at every size', () => {
    expect(placeUnder(tap(58, 94), box, 'front')).toEqual(front(58, 94))
    const small = { left: 0, top: 0, width: 78, height: 201 }
    expect(placeUnder({ clientX: 18, clientY: 45 }, small, 'back')).toEqual(back(58, 94))
    expect(positionOf(front(100, 205))).toEqual({ left: '50%', top: '50%' })
  })

  it('is on the nearest point within reach, on that side only', () => {
    const points = [{ id: 'a', place: front(58, 94) }, { id: 'b', place: front(66, 94) }, { id: 'c', place: back(61, 94) }]
    expect(pointUnder(points, tap(61, 94), box, 'front', 22)?.id).toBe('a')
    expect(pointUnder(points, tap(63, 94), box, 'front', 22)?.id).toBe('b')
    // 22 pixels are 11 units here.
    expect(pointUnder(points, tap(76, 94), box, 'front', 22)?.id).toBe('b')
    expect(pointUnder(points, tap(78, 94), box, 'front', 22)).toBeUndefined()
  })
})

it('starts a point without a tap in the middle of the body', () => {
  for (const side of SIDES) expect(isOnFigure(middleOf(side))).toBe(true)
  expect(SIDES.map((side) => placeName(middleOf(side), t))).toEqual(['Brzuch', 'Dolny grzbiet'])
})

it('writes the days a point was current, as short as they allow', () => {
  const days = (from: string, to: string) => formatPastDays(from, to, '2026-12-24', 'en').replaceAll(/\s/g, ' ')
  expect(days('2026-11-30', '2026-12-20')).toBe('November 30 – December 20')
  expect(days('2026-11-12', '2026-11-16')).toBe('November 12 – 16')
  expect(days('2026-11-12', '2026-11-12')).toBe('November 12')
  expect(days('2024-12-30', '2026-01-02')).toBe('December 30, 2024 – January 2, 2026')
  expect(dayOf(new Date(2026, 11, 24, 0, 5).getTime())).toBe('2026-12-24')
  expect(dayOf(new Date(2026, 11, 24, 23, 55).getTime())).toBe('2026-12-24')
})
