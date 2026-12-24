import { describe, expect, it } from 'vitest'
import { FIGURE, halfShapes, SIDES } from './bodyFigure'
import { isOnFigure, movedPlace, spotOf, type BodyPlace } from './bodyPlaces'

const front = (x: number, y: number): BodyPlace => ({ side: 'front', x, y })
const back = (x: number, y: number): BodyPlace => ({ side: 'back', x, y })

describe('the name of a place', () => {
  it.each([
    // Those in the approved pictures.
    [front(58, 94), 'shoulder', 'right'],
    [front(131, 308), 'knee', 'left'],
    [back(88, 176), 'lowerBack', 'left'],
    [front(74, 206), 'hip', 'right'],
    [front(66, 252), 'thigh', 'right'],
    // What isn't a body part with sets.
    [front(100, 30), 'head', 'middle'],
    [back(90, 30), 'backOfHead', 'left'],
    [front(105, 58), 'neck', 'left'],
    [back(105, 58), 'nape', 'right'],
    [front(32, 219), 'hand', 'right'],
    [back(32, 219), 'hand', 'left'],
    [back(131, 301), 'knee', 'right'],
    [front(68, 395), 'foot', 'right'],
    [back(68, 395), 'heel', 'left'],
    // Between two parts, where the joints are.
    [front(155, 154), 'elbow', 'left'],
    [front(167, 206), 'wrist', 'left'],
    [front(130, 386), 'ankle', 'left'],
    [back(68, 310), 'knee', 'left'],
    [front(110, 212), 'groin', 'left'],
    // In the middle, where the two halves meet.
    [front(100, 75), 'collarbone', 'middle'],
    [front(97, 210), 'groin', 'middle'],
    [back(103, 215), 'buttock', 'middle'],
    // But between the legs it is one or the other.
    [front(102, 222), 'innerThigh', 'left'],
    [back(101, 240), 'thigh', 'right'],
    [front(100, 160), 'abdomen', 'middle'],
    [back(131, 176), 'lowerBack', 'right'],
  ] as const)('%o is %s, %s', (place, region, half) => {
    expect(isOnFigure(place)).toBe(true)
    expect(spotOf(place)).toEqual({ region, half })
  })

  it('has the client’s own right at the viewer’s left on the front, and at the viewer’s right on the back', () => {
    for (const [x, y] of [[55, 95], [48, 135], [35, 180], [68, 250], [68, 300], [68, 395]] as const) {
      expect(spotOf(front(x, y)).half).toBe('right')
      expect(spotOf(front(200 - x, y)).half).toBe('left')
      expect(spotOf(back(x, y)).half).toBe('left')
      expect(spotOf(back(200 - x, y)).half).toBe('right')
    }
  })
})

it('doesn’t give a side to anything in the middle above the legs', () => {
  const regionsWithSide = (side: 'front' | 'back') => {
    const places = Array.from({ length: 402 }, (_, y): BodyPlace => ({ side, x: 100, y: y + 4 }))
    const sided = places.filter(isOnFigure).map(spotOf).filter(({ half }) => half !== 'middle')
    return [...new Set(sided.map(({ region }) => region))]
  }
  expect(regionsWithSide('front')).toEqual(['innerThigh'])
  expect(regionsWithSide('back')).toEqual(['thigh'])
})

describe('the figure', () => {
  it('has a point everywhere on its shapes, also in the lines between them', () => {
    for (const side of SIDES) {
      for (const { outline } of halfShapes(side)) {
        for (const [x, y] of outline) expect(isOnFigure({ side, x, y }), `${side} ${x} ${y}`).toBe(true)
      }
      // Down the middle of the body, from the head to the hips.
      for (let y = 8; y < 208; y++) expect(isOnFigure({ side, x: 100, y }), `${side} ${y}`).toBe(true)
      // Down an arm and a leg.
      for (let t = 0; t <= 1; t += 0.01) {
        expect(isOnFigure({ side, x: 150 + 18 * t, y: 100 + 125 * t }), `${side} arm ${t}`).toBe(true)
        expect(isOnFigure({ side, x: 131, y: 215 + 185 * t }), `${side} leg ${t}`).toBe(true)
      }
    }
  })

  it('has none beside it, nor where there is no place at all', () => {
    for (const [x, y] of [[30, 30], [100, 330], [30, 300], [100, 400], [170, 90], [0, 0], [500, 200], [NaN, 100], [100, Infinity]] as const) {
      expect(isOnFigure(front(x, y))).toBe(false)
      expect(isOnFigure(back(x, y))).toBe(false)
    }
  })
})

describe('moving a point with the arrow keys', () => {
  it('goes a step at a time and never leaves the figure', () => {
    expect(movedPlace(front(100, 160), 'ArrowRight')).toEqual(front(103, 160))
    expect(movedPlace(front(100, 160), 'ArrowUp')).toEqual(front(100, 157))
    let place = front(100, 160)
    for (let i = 0; i < 200; i++) {
      place = movedPlace(place, 'ArrowUp')
      expect(isOnFigure(place)).toBe(true)
    }
    expect(place.y).toBeLessThan(10)
    expect(movedPlace(place, 'ArrowUp')).toEqual(place)
  })

  it('jumps over what is beside the figure, to an arm and to the other side of the body', () => {
    let place = front(100, 160)
    const regions = new Set<string>()
    for (let i = 0; i < 40 && place.side === 'front'; i++) {
      place = movedPlace(place, 'ArrowRight')
      if (place.side === 'front') regions.add(spotOf(place).region)
    }
    expect([...regions]).toEqual(['abdomen', 'elbow'])
    expect(place).toMatchObject({ side: 'back', y: 160 })
    expect(place.x).toBeLessThan(60)
    expect(movedPlace(place, 'ArrowLeft').side).toBe('front')
    for (let i = 0; i < 80; i++) place = movedPlace(place, 'ArrowRight')
    expect(place.side).toBe('back')
  })
})

it('covers the whole view', () => {
  expect(FIGURE).toEqual({ left: 22, top: 4, width: 156, height: 402 })
})
