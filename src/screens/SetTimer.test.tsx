import { act, fireEvent, render, screen } from '@testing-library/react'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Id } from '../../convex/_generated/dataModel'
import { playSound } from '../lib/timerSounds'
import { t } from '../test/t'
import { Workout } from './Workout'

const backend = vi.hoisted(() => ({ page: undefined as unknown, mutate: vi.fn() }))
vi.mock('convex/react', () => ({
  useQuery: (query: FunctionReference<'query'>) => ({ 'trainings:ofClient': backend.page, 'comments:list': [] })[getFunctionName(query)],
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))
vi.mock('../lib/timerSounds', () => ({ playSound: vi.fn(), unlockSounds: vi.fn() }))

const ME = 'u2' as Id<'users'>
const plank = { id: 'e1', name: 'Plank', sets: 2, measure: 'seconds', target: '20–30', note: '', bodyParts: [], hasComments: false, results: [], done: null as unknown }
const setPage = (exercise: object = {}) => {
  backend.page = {
    id: ME,
    name: 'Marek',
    viewer: 'client',
    cycle: { kind: 'simple', repeats: 2 },
    steps: [{ key: '1', finishedOn: null, trainings: 1 }],
    current: '1',
    shown: '1',
    week: { sets: 0, bodyParts: [] },
    trainings: [{ id: 't1', name: 'Trening A', color: 'a', hasComments: false, decision: null, exercises: [{ ...plank, ...exercise }] }],
  }
}
const open = (exercise?: object) => {
  setPage(exercise)
  return render(<Workout id="t1" clientId={ME} />)
}
const seconds = () => document.querySelector<HTMLInputElement>('input[name=amount]')!
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
/** Looks as often as the app does, as each sound belongs to what is on the screen then. */
const wait = (time: number) => {
  for (let left = time * 1000; left > 0; left -= 200) act(() => vi.advanceTimersByTime(Math.min(left, 200)))
}
const clock = () => screen.getByRole('timer', { name: t('endurance.timeLeft') })
const isOff = () => expect(screen.queryByRole('timer')).not.toBeInTheDocument()
const begin = (time = '20') => {
  fireEvent.change(seconds(), { target: { value: time } })
  press(t('workout.startTimer'))
}
const heard = () => vi.mocked(playSound).mock.calls.map(([sound]) => sound)

beforeEach(() => {
  vi.useFakeTimers({ now: new Date(2027, 0, 13, 17, 30) })
  backend.mutate.mockReset().mockResolvedValue(null)
  vi.mocked(playSound).mockClear()
  window.history.replaceState(null, '', '/trainings/t1')
})
afterEach(() => {
  vi.useRealTimers()
})

it('counts 3, 2, 1, then down from the ruler, and leaves the time there to be saved', () => {
  open()
  begin()
  expect(clock()).toHaveTextContent(/^3$/)
  expect(screen.getByText(t('workout.getReady'))).toBeInTheDocument()
  wait(1)
  expect(clock()).toHaveTextContent(/^2$/)
  wait(2)
  expect(clock()).toHaveTextContent('0:20')
  expect(heard()).toEqual(['beep', 'beep', 'beep', 'start'])
  wait(17)
  expect(clock()).toHaveTextContent('0:03')
  wait(3)
  isOff()
  expect(heard().slice(4)).toEqual(['beep', 'beep', 'beep', 'end'])
  expect(seconds()).toHaveValue(20)
  expect(backend.mutate).not.toHaveBeenCalled()
})

it('puts the time held on the ruler when it is stopped early', () => {
  open()
  begin()
  wait(3 + 14.5)
  press(t('workout.stopTimer'))
  isOff()
  expect(seconds()).toHaveValue(14)
  expect(heard()).not.toContain('end')
})

it('leaves the ruler as it was when it is stopped before it counts', () => {
  open()
  begin()
  wait(1)
  press(t('workout.stopTimer'))
  expect(seconds()).toHaveValue(20)
  press(t('workout.startTimer'))
  wait(3 + 4)
  press(t('workout.stopTimer'))
  expect(seconds()).toHaveValue(20)
})

it('stands still while it is paused, and counts 3, 2, 1 again before it goes on', () => {
  open()
  begin()
  wait(3 + 8)
  press(t('endurance.pause'))
  vi.mocked(playSound).mockClear()
  wait(60)
  expect(clock()).toHaveTextContent('0:12')
  expect(heard()).toEqual([])
  press(t('endurance.resume'))
  wait(0.2)
  expect(clock()).toHaveTextContent(/^3$/)
  wait(3 + 2)
  press(t('workout.stopTimer'))
  expect(seconds()).toHaveValue(10)
})

it('has nothing to count without a time, and no timer where the reps are counted', () => {
  const { unmount } = open({ target: '' })
  expect(screen.getByRole('button', { name: t('workout.startTimer') })).toBeDisabled()
  unmount()
  open({ measure: 'reps' })
  expect(screen.queryByRole('button', { name: t('workout.startTimer') })).not.toBeInTheDocument()
})

it('doesn’t bring the time of the timer back over a set that was saved with another', () => {
  const page = open()
  begin()
  wait(3 + 20)
  fireEvent.change(seconds(), { target: { value: '22' } })
  setPage({ done: { id: 'r1', date: '2027-01-13', sets: [{ amount: 22, kg: 0 }] } })
  page.rerender(<Workout id="t1" clientId={ME} />)
  press(/22/)
  expect(seconds()).toHaveValue(22)
})
