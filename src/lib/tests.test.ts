import { describe, expect, it } from 'vitest'
import { changeSince, type Numbers } from '../../convex/model/tests'
import i18n from '../i18n'
import { builtInTests, changeText, resultText, rulerOf, testGraph, type Test } from './tests'

const t = i18n.getFixedT('en')
const tests = () => builtInTests(t) as [Test, Test, Test]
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
