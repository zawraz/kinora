import { describe, expect, it } from 'vitest'
import type { Part } from '../../convex/model/endurance'
import {
  addNumbers,
  close,
  doneOf,
  end,
  isRestJustOver,
  leftOf,
  pause,
  phaseOf,
  readRun,
  reopen,
  restLeftOf,
  resume,
  settle,
  soundOf,
  startNext,
  startRun,
  type Run,
} from './enduranceTimer'

const PARTS: Part[] = [
  { role: 'warmUp', level: 'easy', seconds: 600 },
  { role: 'main', level: 'threshold', seconds: 360, intervals: { count: 2, restSeconds: 120, rest: 'walk' } },
]
const STEADY: Part[] = [{ role: 'main', level: 'easy', seconds: 1200 }]
const T0 = Date.UTC(2027, 0, 13, 17, 30)
/** Seconds after the start. */
const at = (seconds: number) => T0 + seconds * 1000
const begin = (planned = PARTS): Run => startRun({ planned, step: '2', date: '2027-01-13', name: 'Bieg', isSection: false }, T0)

describe('a part', () => {
  it('runs down from its planned time', () => {
    expect(phaseOf(begin(), T0)).toBe('running')
    expect(leftOf(begin(), T0)).toBe(600)
    expect(leftOf(begin(), at(0.2))).toBe(600)
    expect(leftOf(begin(), at(1))).toBe(599)
    expect(leftOf(begin(), at(599.5))).toBe(1)
  })

  it('ends by itself at its planned time, however late anyone looks', () => {
    for (const late of [600, 601, 5000]) {
      const run = settle(begin(), at(late))
      expect(run).toMatchObject({ endedAt: at(600), parts: [{ seconds: 600 }, null, null] })
      expect(phaseOf(begin(), at(late))).toBe('between')
    }
  })

  it('is the same run while nothing happens', () => {
    const run = begin()
    expect(settle(run, at(10))).toBe(run)
    const ended = settle(run, at(700))
    expect(settle(ended, at(900))).toBe(ended)
  })

  it('keeps the time that was run when it is ended early', () => {
    const run = end(begin(), at(222.7))
    expect(run).toMatchObject({ endedAt: at(222.7), parts: [{ seconds: 222 }, null, null] })
  })

  it('has its planned time when the end is tapped too late', () => {
    expect(end(begin(), at(700)).parts[0]).toEqual({ seconds: 600 })
  })

  it('does not end on the second tap of the one that started it', () => {
    const run = begin()
    expect(end(run, at(0.3))).toBe(run)
    expect(pause(run, at(0.3))).toBe(run)
    expect(end(run, at(0.9)).parts[0]).toEqual({ seconds: 1 })
  })

  it('can still be paused, ended and gone on from when the clock of the phone goes back', () => {
    expect(leftOf(begin(), at(-3600))).toBe(600)
    expect(end(begin(), at(-3600))).toMatchObject({ endedAt: at(-3600), parts: [{ seconds: 1 }, null, null] })
    const paused = pause(begin(), at(-3600))
    expect(phaseOf(paused, at(-3500))).toBe('paused')
    expect(leftOf(resume(paused, at(-3500)), at(-3490))).toBe(590)
    const later = pause(begin(), at(100))
    expect(leftOf(resume(later, at(-50)), at(-40))).toBe(490)
    const ended = settle(begin(), at(600))
    expect(startNext(ended, at(-100))).toMatchObject({ place: 1, startedAt: at(-100), parts: [{ seconds: 600, restSeconds: 0 }, null, null] })
  })
})

describe('a pause', () => {
  it('stops the count and moves the end', () => {
    const paused = pause(begin(), at(100))
    expect(phaseOf(paused, at(5000))).toBe('paused')
    expect(leftOf(paused, at(5000))).toBe(500)
    const run = resume(paused, at(400))
    expect(leftOf(run, at(410))).toBe(490)
    expect(settle(run, at(899))).toBe(run)
    expect(settle(run, at(901))).toMatchObject({ endedAt: at(900), parts: [{ seconds: 600 }, null, null] })
  })

  it('adds up with the ones before', () => {
    let run = resume(pause(begin(), at(100)), at(150))
    run = resume(pause(run, at(200)), at(300))
    expect(leftOf(run, at(310))).toBe(600 - 160)
  })

  it('can be ended, with the time that was run', () => {
    expect(end(pause(begin(), at(100)), at(900))).toMatchObject({ endedAt: at(900), pausedAt: null, parts: [{ seconds: 100 }, null, null] })
  })

  it('is nothing twice, nor after the end', () => {
    const paused = pause(begin(), at(100))
    expect(pause(paused, at(200))).toBe(paused)
    const run = begin()
    expect(resume(run, at(5))).toBe(run)
    expect(phaseOf(pause(begin(), at(700)), at(701))).toBe('between')
  })
})

describe('between the parts', () => {
  const first = startNext(settle(begin(), at(600)), at(630))
  const rested = settle(first, at(990))

  it('waits for a tap, and keeps how long the break was', () => {
    expect(first).toMatchObject({ place: 1, startedAt: at(630), endedAt: null })
    expect(first.parts[0]).toEqual({ seconds: 600, restSeconds: 30 })
    expect(leftOf(first, at(640))).toBe(350)
  })

  it('has the rest run since the part ended, also while the app was closed', () => {
    expect(restLeftOf(first, at(1050))).toBe(60)
    expect(restLeftOf(rested, at(990))).toBe(120)
    expect(restLeftOf(rested, at(2000))).toBe(0)
  })

  it('is over for the next part to start only when someone is there then', () => {
    expect(isRestJustOver(rested, at(990 + 119.9))).toBe(false)
    expect(isRestJustOver(rested, at(990 + 120))).toBe(true)
    expect(isRestJustOver(rested, at(990 + 125))).toBe(false)
    expect(isRestJustOver(close(rested), at(990 + 120))).toBe(false)
    expect(isRestJustOver(settle(begin(), at(600)), at(600))).toBe(false)
  })

  it('has no rest where none is planned', () => {
    expect(restLeftOf(begin(), at(610))).toBeNull()
  })

  it('counts a rest that is over, but not a phone left for hours', () => {
    expect(startNext(rested, at(990 + 200)).parts[1]).toEqual({ seconds: 360, restSeconds: 200 })
    expect(startNext(rested, at(990 + 7200)).parts[1]).toEqual({ seconds: 360, restSeconds: 720 })
  })

  it('starts the next part once, and not on the tap that ended the last one', () => {
    const ended = end(begin(), at(100))
    expect(startNext(ended, at(100.3))).toBe(ended)
    const next = startNext(ended, at(110))
    expect(startNext(next, at(110.1))).toBe(next)
  })

  it('keeps the numbers of a part, also through the next ones', () => {
    let run = addNumbers(settle(begin(), at(600)), 0, { meters: 1600 })
    run = addNumbers(run, 0, { pulse: 142 })
    run = startNext(run, at(620))
    expect(run.parts[0]).toEqual({ seconds: 600, restSeconds: 20, meters: 1600, pulse: 142 })
    run = addNumbers(run, 0, { meters: undefined })
    expect(run.parts[0]).toEqual({ seconds: 600, restSeconds: 20, pulse: 142 })
    expect(addNumbers(run, 2, { meters: 5 })).toBe(run)
  })
})

describe('the end', () => {
  it('comes after the last part, which has no break after it', () => {
    let run = settle(begin(STEADY), at(1300))
    expect(phaseOf(run, at(1300))).toBe('between')
    expect(restLeftOf(run, at(1300))).toBeNull()
    expect(startNext(run, at(1310))).toBe(run)
    run = close(run)
    expect(phaseOf(run, at(9000))).toBe('over')
    expect(doneOf(run)).toEqual({ planned: STEADY, seconds: 1200, parts: [{ seconds: 1200 }] })
  })

  it('can come earlier, with the other parts left out, and be taken back', () => {
    const run = close(addNumbers(end(begin(), at(300)), 0, { meters: 800, pulse: 140 }))
    expect(doneOf(run)).toEqual({
      planned: PARTS,
      seconds: 300,
      meters: 800,
      pulse: 140,
      parts: [{ seconds: 300, meters: 800, pulse: 140 }, null, null],
    })
    expect(phaseOf(reopen(run), at(400))).toBe('between')
  })

  it('does not come while a part runs', () => {
    const run = begin()
    expect(close(run)).toBe(run)
  })
})

describe('what is kept on the device', () => {
  it('comes back as it was', () => {
    const run = pause(startNext(end(begin(), at(100)), at(130)), at(200))
    expect(readRun(JSON.stringify(run))).toEqual(run)
  })

  it('is never lost to a number that is typed, not even one the server would refuse', () => {
    let run = startNext(settle(begin(), at(600)), at(601))
    run = addNumbers(end(run, at(700)), 0, { meters: 150_000, pulse: 142.5 })
    run = addNumbers(run, 1, { meters: 150_000.4 })
    expect(run.parts).toEqual([{ seconds: 600, restSeconds: 1, meters: 150_000, pulse: 143 }, { seconds: 99, meters: 150_000 }, null])
    expect(readRun(JSON.stringify(run))).toEqual(run)
  })

  it('is nothing when it is broken, or of another version', () => {
    const run = begin()
    const broken = [
      null,
      '',
      '{',
      'null',
      '[]',
      '"run"',
      JSON.stringify({ ...run, version: 0 }),
      JSON.stringify({ ...run, planned: [] }),
      JSON.stringify({ ...run, planned: [{ role: 'main' }] }),
      JSON.stringify({ ...run, planned: 'x' }),
      JSON.stringify({ ...run, parts: [null] }),
      JSON.stringify({ ...run, parts: [{ seconds: 'x' }, null, null] }),
      JSON.stringify({ ...run, place: 3 }),
      JSON.stringify({ ...run, place: -1 }),
      JSON.stringify({ ...run, startedAt: null }),
      JSON.stringify({ ...run, pausedAt: 'x' }),
      JSON.stringify({ ...run, step: 5 }),
      JSON.stringify({ ...run, endedAt: 5 }),
      JSON.stringify({ ...run, isClosed: true }),
    ]
    for (const text of broken) expect(readRun(text), String(text)).toBeNull()
  })
})

describe('what is heard', () => {
  /** Each sound once, with the seconds it came at, looking as often as the app does. */
  const heard = (run: Run, from: number, to: number) => {
    const sounds: [number, string][] = []
    let last: string | undefined
    for (let tick = from * 5; tick <= to * 5; tick++) {
      const next = soundOf(run, at(tick / 5))
      if (next && next.at !== last) sounds.push([tick / 5, next.sound])
      last = next?.at ?? last
    }
    return sounds
  }

  it('is the start of a part, its last three seconds and its end', () => {
    expect(heard(begin(), 0, 700)).toEqual([[0, 'start'], [597, 'beep'], [598, 'beep'], [599, 'beep'], [600, 'end']])
  })

  it('is also the last seconds of a rest, and the start after it', () => {
    const interval = startNext(settle(begin(), at(600)), at(610))
    expect(heard(settle(interval, at(970)), 970, 1200)).toEqual([[970, 'end'], [1087, 'beep'], [1088, 'beep'], [1089, 'beep'], [1090, 'start']])
  })

  it('is nothing while it is paused, when it was ended by hand, or long after', () => {
    expect(heard(pause(begin(), at(598)), 598, 700)).toEqual([])
    expect(heard(end(begin(), at(300)), 300, 400)).toEqual([])
    expect(soundOf(begin(), at(3000))).toBeNull()
    expect(soundOf(close(settle(begin(STEADY), at(1200))), at(1200))).toBeNull()
  })
})
