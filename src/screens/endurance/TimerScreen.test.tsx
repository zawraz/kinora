import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../../../convex/_generated/dataModel'
import type { Part } from '../../../convex/model/endurance'
import { playSound } from '../../lib/timerSounds'
import { startTest } from '../../lib/testRuns'
import { today } from '../../lib/dates'
import { t } from '../../test/t'
import { ClientHome } from '../ClientHome'
import { Workout } from '../Workout'

const backend = vi.hoisted(() => ({ page: undefined as unknown, mutate: vi.fn() }))
vi.mock('convex/react', () => ({
  useQuery: (query: FunctionReference<'query'>) =>
    ({ 'trainings:ofClient': backend.page, 'comments:list': [] })[getFunctionName(query)],
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) =>
    backend.mutate(getFunctionName(mutation), args),
}))

vi.mock('../../lib/timerSounds', () => ({ playSound: vi.fn(), unlockSounds: vi.fn() }))

const PARTS: Part[] = [
  { role: 'warmUp', level: 'easy', seconds: 60 },
  { role: 'main', level: 'threshold', seconds: 120, intervals: { count: 2, restSeconds: 60, rest: 'walk' } },
]
const EASY: Part[] = [{ role: 'main', level: 'easy', seconds: 60 }]
const ME = 'u2' as Id<'users'>
const KEY = 'kinora.timer.u2.t1'

const EXERCISE = { id: 'e1', name: 'Dipy', sets: 1, measure: 'reps', target: '6–8', note: '', bodyParts: [], hasComments: false, results: [], done: null }
const setPage = (training: object | null, fields: object = {}) => {
  backend.page = {
    id: 'u2',
    name: 'Marek',
    viewer: 'client',
    cycle: { kind: 'simple', repeats: 2 },
    steps: [{ key: '1', finishedOn: null, trainings: 1 }],
    current: '1',
    shown: '1',
    week: { sets: 0, bodyParts: [] },
    paces: { threshold: 285 },
    trainings: training
      ? [{ id: 't1', name: 'Bieg', color: 'a', hasComments: false, decision: null, exercises: [], kind: 'endurance', endurance: { parts: PARTS, done: null, last: null }, ...training }]
      : [],
    ...fields,
  }
}
const open = () => render(<Workout id="t1" clientId={ME} />)
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const press = (name: string | RegExp) => fireEvent.click(button(name))
const wait = (seconds: number) => act(() => vi.advanceTimersByTime(seconds * 1000))
const clock = () => screen.getByRole('timer', { name: t('endurance.timeLeft') })
const begin = () => {
  setPage({})
  const page = open()
  press(t('endurance.startTimer'))
  return page
}
const interval = (number: number) => t('endurance.interval', { number, all: 2 })

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2027, 0, 13, 17, 30) })
  backend.mutate.mockReset().mockResolvedValue({ isCompleted: true, isGone: false })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  window.history.replaceState(null, '', '/trainings/t1')
})
afterEach(() => {
  vi.useRealTimers()
  Reflect.deleteProperty(navigator, 'wakeLock')
})

describe('the live timer', () => {
  it('is heard at the start and the end of a part and of a rest, and in their last seconds', () => {
    vi.mocked(playSound).mockClear()
    begin()
    const heard = (seconds: number) => {
      for (let tick = 0; tick < seconds; tick++) wait(1)
      return vi.mocked(playSound).mock.calls.splice(0).map(([sound]) => sound)
    }
    expect(heard(50)).toEqual(['start'])
    expect(heard(20)).toEqual(['beep', 'beep', 'beep', 'end'])
    press(t('endurance.start.interval', { number: 1 }))
    expect(heard(125)).toEqual(['start', 'beep', 'beep', 'beep', 'end'])
    // The next part starts by itself, with one sound for both.
    expect(heard(60)).toEqual(['beep', 'beep', 'beep', 'start'])
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(interval(2))
    expect(clock()).toBeInTheDocument()
  })

  it('counts a part down and says what comes next', () => {
    begin()
    expect(window.location.pathname).toBe('/trainings/t1/timer')
    expect(clock()).toHaveTextContent('1:00')
    wait(18)
    expect(clock()).toHaveTextContent('0:42')
    expect(screen.getByText('Interwał 1')).toBeVisible()
    // The pace is about the main part only.
    expect(screen.queryByText(/4:45/)).toBeNull()
  })

  it('ends a part by itself, says so, and waits for the next tap', () => {
    begin()
    wait(61)
    expect(screen.queryByRole('timer')).toBeNull()
    expect(screen.getByText(t('endurance.ended', { name: 'Rozgrzewka' }))).toBeInTheDocument()
    wait(100)
    press(t('endurance.start.interval', { number: 1 }))
    expect(screen.getByRole('heading', { name: interval(1) })).toHaveFocus()
    expect(screen.getByText('około 4:45 /km')).toBeVisible()
    expect(screen.getByText('1 min marszu, potem interwał 2')).toBeVisible()
  })

  it('runs the rest down while the numbers are entered', () => {
    begin()
    wait(61)
    press(t('endurance.start.interval', { number: 1 }))
    wait(130)
    const rest = screen.getByRole('timer', { name: t('endurance.restLeft') })
    expect(rest).toHaveTextContent('0:50')
    // Away when it ended: nothing starts behind the client's back.
    wait(60)
    expect(rest).toHaveTextContent('0:00')
    expect(screen.getByText(/Koniec przerwy/)).toBeInTheDocument()
    expect(button(t('endurance.start.interval', { number: 2 }))).toBeVisible()
  })

  it('stands still in a pause', () => {
    begin()
    wait(10)
    press(t('endurance.pause'))
    wait(500)
    expect(clock()).toHaveTextContent('0:50')
    press(t('endurance.resume'))
    wait(5)
    expect(clock()).toHaveTextContent('0:45')
  })

  it('is where it should be after the app was closed', () => {
    begin().unmount()
    vi.setSystemTime(Date.now() + 40_000)
    const page = open()
    expect(clock()).toHaveTextContent('0:20')
    page.unmount()
    vi.setSystemTime(Date.now() + 3_600_000)
    open()
    expect(button(t('endurance.start.interval', { number: 1 }))).toBeVisible()
    expect(screen.getByText('1:00 min')).toBeVisible()
  })

  it('needs no connection to go on', () => {
    begin().unmount()
    backend.page = undefined
    open()
    expect(clock()).toBeVisible()
  })

  it('shows the training when what is on the device is broken', () => {
    localStorage.setItem(KEY, '{"version":1,"planned":')
    window.history.replaceState(null, '', '/trainings/t1/timer')
    setPage({})
    open()
    expect(button(t('endurance.startTimer'))).toBeVisible()
  })

  it('is gone back to from the training, or discarded on a second press', () => {
    begin()
    wait(5)
    act(() => {
      window.history.pushState(null, '', '/trainings/t1')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(screen.queryByRole('button', { name: t('endurance.markDone') })).toBeNull()
    press(t('endurance.toTimer'))
    expect(clock()).toHaveTextContent('0:55')
    act(() => {
      window.history.pushState(null, '', '/trainings/t1')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    press(t('endurance.discard'))
    expect(localStorage.getItem(KEY)).not.toBeNull()
    wait(1)
    press(t('endurance.discardSure'))
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(button(t('endurance.markDone'))).toBeVisible()
  })

  it('is only of the account it was started on', () => {
    begin().unmount()
    window.history.replaceState(null, '', '/trainings/t1')
    render(<Workout id="t1" clientId={'u3' as Id<'users'>} />)
    expect(button(t('endurance.startTimer'))).toBeVisible()
  })
})

describe('the end of the timer', () => {
  const toEnd = () => {
    begin()
    wait(61)
    const pulse = screen.getByRole('slider', { name: t('workout.ruler', { what: t('endurance.totals.pulse') }) })
    fireEvent.keyDown(pulse, { key: 'ArrowRight' })
    wait(9)
    press(t('endurance.start.interval', { number: 1 }))
    wait(100)
    press(t('endurance.endNow'))
    wait(30)
    press(t('endurance.start.interval', { number: 2 }))
    wait(121)
    press(t('workout.finish'))
  }
  const DONE = {
    planned: PARTS,
    seconds: 60 + 10 + 100 + 30 + 120,
    pulse: 141,
    parts: [{ seconds: 60, restSeconds: 10, pulse: 141 }, { seconds: 100, restSeconds: 30 }, { seconds: 120 }],
  }

  it('sends every part once, however often it is tapped', async () => {
    toEnd()
    expect(screen.getByText(t('endurance.allDone'))).toBeVisible()
    fireEvent.click(button(t('endurance.finish')))
    fireEvent.click(button(t('endurance.finish')))
    await act(async () => {})
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('endurance:save', {
      id: 't1',
      step: '1',
      date: '2027-01-13',
      done: DONE,
      isComplete: true,
    })
    expect(window.location.pathname).toBe('/')
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('keeps everything when sending fails, to be sent again', async () => {
    backend.mutate.mockRejectedValueOnce(new Error('offline'))
    toEnd()
    press(t('endurance.finish'))
    await act(async () => {})
    expect(screen.getByRole('alert')).toHaveTextContent(t('client.failed'))
    expect(localStorage.getItem(KEY)).not.toBeNull()
    press(t('endurance.finish'))
    await act(async () => {})
    expect(backend.mutate.mock.calls[1][1].done).toEqual(DONE)
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('lets every part be corrected first', async () => {
    toEnd()
    press(/Interwał 1/)
    const sheet = screen.getByRole('dialog')
    const pulse = within(sheet).getByRole('slider', { name: t('workout.ruler', { what: t('endurance.totals.pulse') }) })
    fireEvent.keyDown(pulse, { key: 'ArrowRight' })
    fireEvent.click(within(sheet).getByRole('button', { name: t('client.save') }))
    await act(async () => {})
    press(t('endurance.finish'))
    await act(async () => {})
    expect(backend.mutate.mock.calls[0][1].done.parts[1]).toEqual({ seconds: 100, restSeconds: 30, pulse: 166 })
  })

  it('can come before all the parts are done, and be taken back', async () => {
    begin()
    wait(61)
    press(t('endurance.finishHere'))
    expect(screen.getByText(t('endurance.finishedEarlier'))).toBeVisible()
    press(t('endurance.goOn'))
    press(t('endurance.finishHere'))
    press(t('endurance.finish'))
    await act(async () => {})
    expect(backend.mutate.mock.calls[0][1].done.parts).toEqual([{ seconds: 60 }, null, null])
  })

  it('waits for a number that can’t be true to be corrected, while the rest runs on', () => {
    begin()
    wait(61)
    press(t('endurance.start.interval', { number: 1 }))
    wait(121)
    const pulse = screen.getByRole('spinbutton', { name: t('endurance.totals.pulse') })
    fireEvent.change(pulse, { target: { value: '999' } })
    press(t('endurance.start.interval', { number: 2 }))
    press(t('endurance.finishHere'))
    expect(pulse).toBeVisible()
    wait(30)
    expect(screen.getByRole('timer', { name: t('endurance.restLeft') })).toHaveTextContent('0:29')
    fireEvent.change(pulse, { target: { value: '160' } })
    press(t('endurance.start.interval', { number: 2 }))
    wait(121)
    fireEvent.change(screen.getByRole('spinbutton', { name: t('endurance.totals.pulse') }), { target: { value: '3' } })
    press(t('workout.finish'))
    expect(screen.queryByText(t('endurance.allDone'))).toBeNull()
  })

  it('doesn’t start the next part by itself over a number that can’t be true', () => {
    begin()
    wait(61)
    press(t('endurance.start.interval', { number: 1 }))
    wait(121)
    const pulse = screen.getByRole('spinbutton', { name: t('endurance.totals.pulse') })
    fireEvent.change(pulse, { target: { value: '999' } })
    for (let second = 0; second < 70; second++) wait(1)
    expect(pulse).toBeVisible()
    fireEvent.change(pulse, { target: { value: '160' } })
    press(t('endurance.start.interval', { number: 2 }))
    expect(clock()).toHaveTextContent('2:00')
  })

  it('says when the distance is too long to be saved', () => {
    begin()
    wait(61)
    const distance = () => screen.getByRole('spinbutton', { name: t('endurance.quantities.distance') })
    fireEvent.change(distance(), { target: { value: '150000' } })
    press(t('endurance.start.interval', { number: 1 }))
    wait(121)
    fireEvent.change(distance(), { target: { value: '150000' } })
    press(t('endurance.finishHere'))
    expect(screen.getByRole('alert')).toHaveTextContent('200 km')
    expect(button(t('endurance.finish'))).toBeDisabled()
  })

  it('says when the training was no longer in the plan', async () => {
    backend.mutate.mockResolvedValue({ isCompleted: false, isGone: true })
    toEnd()
    press(t('endurance.finish'))
    await act(async () => {})
    expect(screen.getByRole('status')).toHaveTextContent('Wynik zapisany. Trening nie jest już w planie.')
    expect(localStorage.getItem(KEY)).toBeNull()
  })

  it('can still be sent when the coach has removed the training', async () => {
    begin().unmount()
    vi.setSystemTime(Date.now() + 61_000)
    setPage(null)
    window.history.replaceState(null, '', '/trainings/t1')
    open()
    press(t('endurance.finishHere'))
    press(t('endurance.finish'))
    await act(async () => {})
    expect(backend.mutate).toHaveBeenCalledOnce()
    expect(window.location.pathname).toBe('/')
  })

  it('goes by the parts it began with when the coach changes them', () => {
    begin().unmount()
    setPage({ endurance: { parts: EASY, done: null, last: null } })
    open()
    expect(screen.getByText('Interwał 1')).toBeVisible()
  })

  it('of a section goes back to the training, without completing it', async () => {
    const section = { kind: undefined, endurance: { parts: EASY, done: null, last: null } }
    setPage(section)
    open()
    press(t('endurance.startTimer'))
    wait(61)
    press(t('workout.finish'))
    press(t('endurance.done'))
    await act(async () => {})
    expect(backend.mutate.mock.calls[0][1]).toMatchObject({ isComplete: false, done: { parts: [{ seconds: 60 }] } })
    expect(window.location.pathname).toBe('/trainings/t1')
  })

  it('of a section leads to the next exercise still to do, not to one skipped before it', async () => {
    const exercise = (id: string, name: string) => ({ id, name, sets: 1, measure: 'reps', target: '6–8', note: '', bodyParts: [], hasComments: false, results: [], done: null })
    const section = { kind: undefined, exercises: [exercise('e1', 'Dipy'), exercise('e2', 'Plank')], enduranceAt: 1, endurance: { parts: EASY, done: null, last: null } }
    setPage(section)
    open()
    press(t('workout.skip'))
    press(t('endurance.startTimer'))
    wait(61)
    press(t('workout.finish'))
    backend.mutate.mockImplementation(async () => {
      setPage({ ...section, endurance: { parts: EASY, done: { date: today(), planned: EASY }, last: null } })
      return { isCompleted: false, isGone: false }
    })
    press(t('endurance.done'))
    await act(async () => {})
    expect(screen.getByRole('heading', { level: 2, name: 'Plank' })).toBeVisible()
  })
})

describe('a timer no card leads to', () => {
  const home = () => {
    window.history.replaceState(null, '', '/')
    return render(<ClientHome id={ME} firstName="Marek" />)
  }
  const unfinished = () => screen.queryByRole('button', { name: /Niedokończony: Bieg/ })
  const start = () => begin().unmount()

  it('of a test is there for the client whose it is, also beside another step', () => {
    const run = startTest({ name: '5 minutes MAS', level: 'mas' }, 300, '2027-01-13', Date.now())
    localStorage.setItem('kinora.timer.u2.test.u2.mas', JSON.stringify(run))
    localStorage.setItem('kinora.timer.u2.test.u3.threshold', JSON.stringify(run))
    setPage({}, { shown: '2' })
    home()
    fireEvent.click(screen.getByRole('button', { name: /^Niedokończony/ }))
    expect(window.location.pathname).toBe('/tests/mas/timer')
  })

  it.each([
    ['the training was removed', () => setPage({ id: 't2' })],
    ['that was the only one', () => setPage(null, { steps: [{ key: '1', finishedOn: null, trainings: 0 }] })],
    ['a new plan was started', () => setPage({ id: 't9' }, { steps: [{ key: '1', finishedOn: null, trainings: 1 }] })],
    ['its section was taken out of the training', () => setPage({ kind: 'strength', endurance: null, exercises: [EXERCISE] })],
    ['it was completed elsewhere', () => setPage({ decision: { isSkipped: false, date: '2027-01-13' } })],
    ['the cycle is over', () => setPage({}, { current: null })],
  ])('is on the start screen when %s', (_, change) => {
    start()
    change()
    const page = home()
    fireEvent.click(unfinished()!)
    expect(window.location.pathname).toBe('/trainings/t1/timer')
    page.unmount()
    open()
    expect(clock()).toBeVisible()
    press(t('endurance.discard'))
    wait(1)
    press(t('endurance.discardSure'))
    expect(localStorage.getItem(KEY)).toBeNull()
    expect(window.location.pathname).toBe('/')
  })

  it('is not there while its card is, for another account, or when it is broken', () => {
    start()
    setPage({})
    let page = home()
    expect(unfinished()).toBeNull()
    page.unmount()
    setPage({ id: 't2' }, { id: 'u3' })
    page = render(<ClientHome id={'u3' as Id<'users'>} firstName="Ewa" />)
    expect(unfinished()).toBeNull()
    page.unmount()
    setPage({ id: 't2' })
    localStorage.setItem(KEY, '{"version":1')
    home()
    expect(screen.queryByText(/Niedokończony/)).toBeNull()
  })

  it('has no way to be discarded from the timer while its card is there', () => {
    begin()
    expect(screen.queryByRole('button', { name: t('endurance.discard') })).toBeNull()
  })
})

describe('the numbers entered without the timer', () => {
  it('are there again when the timer is discarded', () => {
    setPage({})
    open()
    fireEvent.change(screen.getByRole('spinbutton', { name: t('endurance.totals.pulse') }), { target: { value: '150' } })
    press(t('endurance.startTimer'))
    act(() => {
      window.history.pushState(null, '', '/trainings/t1')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    press(t('endurance.discard'))
    wait(1)
    press(t('endurance.discardSure'))
    expect(screen.getByRole('spinbutton', { name: t('endurance.totals.pulse') })).toHaveValue(150)
  })
})

describe('the screen', () => {
  it('leaves no lock behind when two are given at once', async () => {
    const release = vi.fn().mockResolvedValue(undefined)
    const given: ((lock: object) => void)[] = []
    const request = vi.fn(() => new Promise((resolve) => given.push(resolve)))
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
    const page = begin()
    act(() => void document.dispatchEvent(new Event('visibilitychange')))
    expect(given).toHaveLength(2)
    await act(async () => given.forEach((give) => give({ released: false, release })))
    expect(release).toHaveBeenCalledOnce()
    page.unmount()
    expect(release).toHaveBeenCalledTimes(2)
  })

  it('is kept on while a part or a rest runs, and asked for again', async () => {
    const release = vi.fn().mockResolvedValue(undefined)
    const locks: { released: boolean; release: typeof release }[] = []
    const request = vi.fn(async () => {
      const lock = { released: false, release }
      locks.push(lock)
      return lock
    })
    Object.defineProperty(navigator, 'wakeLock', { value: { request }, configurable: true })
    begin()
    await act(async () => {})
    expect(request).toHaveBeenCalledExactlyOnceWith('screen')
    locks[0].released = true
    await act(async () => document.dispatchEvent(new Event('visibilitychange')))
    expect(request).toHaveBeenCalledTimes(2)
    wait(1)
    expect(release).not.toHaveBeenCalled()
    press(t('endurance.pause'))
    await act(async () => {})
    expect(release).toHaveBeenCalledOnce()
  })
})
