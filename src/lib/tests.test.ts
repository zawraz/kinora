import { describe, expect, it } from 'vitest'
import type { Id } from '../../convex/_generated/dataModel'
import { UNITS, type TestFields, type Unit } from '../../convex/model/ownTests'
import { changeSince, checkNumbers, QUANTITIES, type Numbers, type Quantity } from '../../convex/model/tests'
import i18n from '../i18n'
import { betterChoices, builtInTests, changeText, measuresText, resultFacts, resultText, rulerOf, testGraph, withMeasures, type BuiltInTest, type OwnTest, type Test } from './tests'

const t = i18n.getFixedT('en')
const tests = () => builtInTests(t) as [BuiltInTest, BuiltInTest, BuiltInTest]
const change = (test: Test, now: Numbers, before: Numbers) => changeText(test, changeSince(test, now, before)!, t, 'en')

describe('a result in words', () => {
  it('has what counts, with the decimal of a speed', () => {
    const [talk, threshold, mas] = tests()
    expect(resultText(talk, { pulse: 148, speed: 105 }, t, 'en')).toBe('148 bpm, 10.5 km/h')
    expect(resultText(threshold, { pulse: 168, distance: 6316 }, t, 'en')).toBe('168 bpm, 4:45 /km')
    expect(resultText(mas, { distance: 1420 }, t, 'pl')).toBe('1420 m, 17,0 km/h')
  })

  it('says how much it changed', () => {
    const [talk, threshold, mas] = tests()
    expect(change(talk, { pulse: 148, speed: 105 }, { pulse: 148, speed: 100 })).toBe('+0.5 km/h')
    expect(change(mas, { distance: 1360 }, { distance: 1420 })).toBe('−60 m')
    expect(change(threshold, { pulse: 168, distance: 6316 }, { pulse: 168, distance: 6143 })).toBe('8 s/km faster')
    expect(change(threshold, { pulse: 168, distance: 6143 }, { pulse: 168, distance: 6316 })).toBe('8 s/km slower')
    expect(change(mas, { distance: 1420 }, { distance: 1420 })).toBe('Same as before')
  })
})

describe('the rulers', () => {
  it('rest at the last time, else at what is usual, and let through what a result can be', () => {
    const [talk, threshold, mas] = tests()
    expect(rulerOf(mas, 'distance', 1420)).toMatchObject({ rest: 1420, precision: 10, unit: 'm', scale: { min: 90, max: 5000 } })
    expect(rulerOf(mas, 'distance', undefined).rest).toBe(830)
    expect(rulerOf(threshold, 'distance', undefined)).toMatchObject({ rest: 5000, precision: 1 })
    expect(rulerOf(threshold, 'pulse', undefined).rest).toBe(165)
    expect(rulerOf(talk, 'speed', 105)).toMatchObject({ rest: 10.5, precision: 0.1, unit: 'km/h', scale: { min: 1, max: 60 } })
    expect(rulerOf(talk, 'speed', undefined).rest).toBe(10)
  })
})

describe('the graph', () => {
  it('is of the number that decides, between round numbers', () => {
    const graph = testGraph(tests()[2], [1290, 1340, 1360, 1420].map((distance, index) => ({ day: `2026-0${index + 1}-01`, numbers: { distance } })), t, 'en')
    expect(graph.title).toBe('Distance, m')
    expect(graph.levels.map(({ label }) => label)).toEqual(['1,250', '1,300', '1,350', '1,400', '1,450'])
    expect(graph.points.map(({ value }) => value)).toEqual([1290, 1340, 1360, 1420])
  })

  it('has a faster pace higher', () => {
    const results = [{ day: '2026-10-01', numbers: { pulse: 168, distance: 6143 } }, { day: '2026-12-12', numbers: { pulse: 168, distance: 6316 } }]
    const { title, points, levels, texts } = testGraph(tests()[1], results, t, 'en')
    expect(title).toBe('Pace, min/km')
    expect(texts).toEqual(['4:53 /km', '4:45 /km'])
    expect(points[1]!.value).toBeGreaterThan(points[0]!.value)
    expect(levels.find(({ value }) => value === -286)?.label).toBe('4:46')
  })

  it('has room around one result', () => {
    const { points, levels } = testGraph(tests()[0], [{ day: '2026-12-12', numbers: { pulse: 148, speed: 105 } }], t, 'en')
    expect(points).toHaveLength(1)
    const values = levels.map(({ value }) => value)
    expect(Math.min(...values)).toBeLessThan(105)
    expect(Math.max(...values)).toBeGreaterThan(105)
    expect(testGraph(tests()[0], [], t, 'en').levels).toEqual([])
  })
})

/** A coach's test of one thing, which decides. */
const own = (what: Quantity, unit?: Unit, isLessBetter = false): OwnTest => ({
  id: 'k1' as Id<'clientTests'>,
  name: 'Spacer farmera',
  how: 'Hala.',
  isMine: true,
  measures: [{ what, ...(unit && { unit }) }],
  decides: { what, isLessBetter },
})
const point = (day: string, numbers: Numbers) => ({ day: `2026-12-${day}`, numbers })

describe('what a coach’s own test measures', () => {
  // Each with a first and a later result in base units, and everything that is shown of them.
  const cases = [
    { what: 'distance', unit: 'm', then: 95, now: 85, rest: 100, onRuler: 85, sign: 'm', step: 10, precision: 1, limits: [1, 200_000], text: '85 m', more: '−10 m', title: 'Distance, m', line: '90' },
    { what: 'distance', unit: 'km', then: 5000, now: 5250, rest: 0.1, onRuler: 5.25, sign: 'km', step: 0.1, precision: 0.001, limits: [0.001, 200], text: '5.25 km', more: '+0.25 km', title: 'Distance, km', line: '5.1' },
    { what: 'time', unit: 's', then: 60, now: 72, rest: 60, onRuler: 72, sign: 's', step: 1, precision: 1, limits: [1, 86_400], text: '72 s', more: '+12 s', title: 'Time, s', line: '65' },
    { what: 'time', unit: 'min', then: 600, now: 454, rest: 30, onRuler: 7.57, sign: 'min', step: 5 / 60, precision: 0.01, limits: [0.02, 1440], text: '7:34 min', more: '−2:26 min', title: 'Time, min', line: '9' },
    { what: 'weight', then: 575, now: 600, rest: 20, onRuler: 60, sign: 'kg', step: 0.5, precision: 0.1, limits: [0.5, 1000], text: '60 kg', more: '+2.5 kg', title: 'Weight, kg', line: '59' },
    { what: 'reps', then: 10, now: 12, rest: 10, onRuler: 12, sign: '', step: 1, precision: 1, limits: [1, 1000], text: '12', more: '+2', title: 'Reps', line: '11' },
    { what: 'pulse', then: 150, now: 146, rest: 140, onRuler: 146, sign: 'bpm', step: 1, precision: 1, limits: [40, 240], text: '146 bpm', more: '−4 bpm', title: 'Average pulse, bpm', line: '148' },
    { what: 'speed', then: 100, now: 105, rest: 10, onRuler: 10.5, sign: 'km/h', step: 0.1, precision: 0.1, limits: [1, 60], text: '10.5 km/h', more: '+0.5 km/h', title: 'Speed, km/h', line: '10.2' },
  ] as const

  it('covers everything there is to tick, in every unit', () => {
    const all = QUANTITIES.flatMap((what) => UNITS[what]?.map((unit) => `${what} ${unit}`) ?? [what])
    expect(cases.map((each) => ('unit' in each ? `${each.what} ${each.unit}` : each.what))).toEqual(all)
  })

  it.each(cases)('$what $unit has a ruler that starts, steps and ends where it should', ({ what, now, rest, onRuler, sign, step, precision, limits, ...each }) => {
    const test = own(what, 'unit' in each ? each.unit : undefined)
    expect(rulerOf(test, what, undefined).rest).toBe(rest)
    const ruler = rulerOf(test, what, now)
    expect(ruler).toMatchObject({ rest: onRuler, unit: sign, precision, scale: { step, min: limits[0], max: limits[1] } })
    expect(ruler.inUnit(now)).toBe(onRuler)
    // The browser refuses what isn't a whole number of steps from the lowest, so the lowest must be one too.
    expect(Math.abs(limits[0] / precision - Math.round(limits[0] / precision))).toBeLessThan(1e-9)
    // The numbers under the marks need room.
    expect((ruler.scale.labelEvery / ruler.scale.step) * ruler.scale.gap).toBeGreaterThanOrEqual(30)
    for (const end of limits) expect(() => checkNumbers(test, { [what]: Math.round(end * ruler.base) })).not.toThrow()
  })

  it.each(cases)('$what $unit is said, compared both ways, and drawn', ({ what, then, now, text, more, title, line, ...each }) => {
    const unit = 'unit' in each ? each.unit : undefined
    const [first, last] = [{ [what]: then }, { [what]: now }]
    for (const isLessBetter of [false, true]) {
      const test = own(what, unit, isLessBetter)
      expect(resultFacts(test, last, t, 'en')).toEqual([{ what, text }])
      expect(change(test, last, first)).toBe(more)
      expect(changeSince(test, last, first)!.is).toBe(now > then === isLessBetter ? 'worse' : 'better')
      const graph = testGraph(test, [point('01', first), point('02', last)], t, 'en')
      expect(graph.title).toBe(title)
      expect(graph.levels.map(({ label }) => label)).toContain(line)
      // Better is higher.
      expect(graph.points[1]!.value > graph.points[0]!.value).toBe(now > then !== isLessBetter)
    }
  })

  it('keeps every whole second and metre on a ruler in the bigger unit', () => {
    const [min, km] = [rulerOf(own('time', 'min'), 'time', undefined), rulerOf(own('distance', 'km'), 'distance', undefined)]
    for (let value = 1; value <= 4000; value++) {
      expect(Math.round(min.inUnit(value) * 60)).toBe(value)
      expect(Math.round(km.inUnit(value) * 1000)).toBe(value)
    }
  })

  it('stays readable when metres become kilometres', () => {
    const test = own('distance', 'km')
    expect(resultText(test, { distance: 85 }, t, 'en')).toBe('0.085 km')
    const labels = testGraph(test, [point('01', { distance: 85 }), point('02', { distance: 95 })], t, 'en').levels.map(({ label }) => label)
    expect(new Set(labels).size).toBe(labels.length)
  })
})

describe('a result from before the test changed', () => {
  const test: OwnTest = { ...own('distance', 'm'), measures: [{ what: 'distance', unit: 'm' }, { what: 'speed' }] }

  it('still has what is no longer measured, and nothing worked out for what it lacks', () => {
    expect(resultFacts(test, { distance: 100, time: 20 }, t, 'en')).toEqual([
      { what: 'distance', text: '100 m' },
      { what: 'time', text: '20 s' },
    ])
    expect(resultText({ ...test, measures: [{ what: 'reps' }] }, { reps: 8 }, t, 'en')).toBe('8 reps')
  })

  it('is left out of the graph and the comparison without the number that decides', () => {
    const now: OwnTest = { ...test, decides: { what: 'speed', isLessBetter: false } }
    expect(changeSince(now, { distance: 100, speed: 120 }, { distance: 100, time: 20 })).toBeNull()
    expect(testGraph(now, [point('01', { distance: 100, time: 20 })], t, 'en').points).toEqual([])
  })
})

describe('making a test', () => {
  const fields: TestFields = { name: 'Sanki', how: 'Hala.', measures: [{ what: 'distance', unit: 'm' }, { what: 'time', unit: 's' }], decides: { what: 'time', isLessBetter: true } }

  it('offers more and less of everything that is ticked', () => {
    expect(betterChoices(fields.measures, t).map(({ text }) => text)).toEqual([
      'The distance is longer',
      'The distance is shorter',
      'The time is longer',
      'The time is shorter',
    ])
    expect(betterChoices([], t)).toEqual([])
  })

  it('goes back to the first choice once the chosen one is gone', () => {
    expect(withMeasures(fields, [{ what: 'time', unit: 'min' }]).decides).toEqual({ what: 'time', isLessBetter: true })
    expect(withMeasures(fields, [{ what: 'weight' }, { what: 'distance', unit: 'm' }])).toMatchObject({
      // In the order of the list, whatever was ticked first.
      measures: [{ what: 'distance' }, { what: 'weight' }],
      decides: { what: 'distance', isLessBetter: false },
    })
  })

  it('says in a line what a test measures', () => {
    expect(measuresText([{ what: 'time', unit: 's' }, { what: 'pulse' }], t)).toBe('Time, average pulse')
  })
})
