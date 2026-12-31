import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { ConvexError } from 'convex/values'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../../../convex/_generated/dataModel'
import { totalsOf, type Part } from '../../../convex/model/endurance'
import { today } from '../../lib/dates'
import { t } from '../../test/t'
import { Workout } from '../Workout'

const backend = vi.hoisted(() => ({ page: undefined as unknown, asked: [] as unknown[], mutate: vi.fn(), none: [] }))
vi.mock('convex/react', () => ({
  useQuery: (query: FunctionReference<'query'>, args: unknown) => {
    if (args === 'skip') return undefined
    if (getFunctionName(query) !== 'trainings:ofClient') return backend.none
    backend.asked.push(args)
    return backend.page
  },
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) =>
    backend.mutate(getFunctionName(mutation), args),
}))

const PARTS: Part[] = [
  { role: 'warmUp', level: 'easy', seconds: 600 },
  { role: 'main', level: 'threshold', seconds: 360, pulse: { from: 164, to: 170 }, intervals: { count: 2, restSeconds: 120, rest: 'walk' } },
]
const EASY: Part[] = [{ role: 'main', level: 'easy', seconds: 1200 }]
const EXERCISE = { id: 'e1', name: 'Dipy', sets: 1, measure: 'reps', target: '6–8', note: '', bodyParts: [], hasComments: false, results: [], done: { id: 'r1', date: today(), sets: [{ amount: 8, kg: null }] } }

const open = (training: object, fields: object = {}) => {
  backend.page = {
    id: 'u2',
    name: 'Marek',
    viewer: 'client',
    cycle: { kind: 'simple', repeats: 2 },
    steps: [{ key: '1', finishedOn: null, trainings: 1 }],
    current: '1',
    shown: '1',
    week: { sets: 0, bodyParts: [] },
    paces: {},
    trainings: [{ id: 't1', name: 'Bieg', color: 'a', hasComments: false, decision: null, exercises: [], ...training }],
    ...fields,
  }
  return render(<Workout id="t1" clientId={'u2' as Id<'users'>} />)
}
const run = (endurance: object = {}, fields: object = {}, training: object = {}) =>
  open({ kind: 'endurance', endurance: { parts: PARTS, done: null, last: null, ...endurance }, ...training }, fields)
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const slider = (what: string) => screen.getByRole('slider', { name: t('workout.ruler', { what }) })

beforeEach(() => {
  backend.asked = []
  backend.mutate.mockReset().mockResolvedValue({ isCompleted: true, isGone: false })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  window.history.replaceState(null, '', '/trainings/t1')
})

describe('an endurance training of the client', () => {
  it('shows every part, and the pace only when there is one', () => {
    run({}, { paces: { threshold: 285 } })
    expect(screen.getByText(t('endurance.minutesInAll', { count: 24 }))).toBeVisible()
    expect(screen.getByText(/4:45/)).toHaveTextContent('Tempo około 4:45 /km. Potem 2 min marszu.')
  })

  it('leaves the pace out without a last time', () => {
    run()
    expect(screen.queryByText(/Tempo około/)).toBeNull()
  })

  it('is marked as done with nothing filled in', async () => {
    run()
    await userEvent.click(button(t('endurance.markDone')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('endurance:save', {
      id: 't1',
      step: '1',
      date: today(),
      done: { planned: PARTS },
      isComplete: true,
    })
    expect(window.location.pathname).toBe('/')
  })

  it('is marked as done with what was entered', async () => {
    run({ last: { date: '2026-01-05', planned: PARTS, meters: 4000, seconds: 1500, pulse: 158 } })
    slider(t('endurance.quantities.distance')).focus()
    await userEvent.keyboard('{ArrowRight}')
    slider(t('endurance.totals.pulse')).focus()
    await userEvent.keyboard('{ArrowRight}')
    await userEvent.click(button(t('endurance.markDone')))
    expect(backend.mutate.mock.calls[0][1].done).toEqual({ planned: PARTS, meters: 4100, pulse: 159 })
  })

  it('stays with what was entered when saving fails', async () => {
    backend.mutate.mockRejectedValue(new Error('offline'))
    run()
    await userEvent.click(button(t('endurance.markDone')))
    expect(screen.getByRole('alert')).toHaveTextContent(t('client.failed'))
    expect(button(t('endurance.markDone'))).toBeEnabled()
  })

  it('is sent once, however often it is tapped, and leaves whoever has gone elsewhere alone', async () => {
    let answer = (_: object) => {}
    backend.mutate.mockReturnValue(new Promise((resolve) => (answer = resolve)))
    const { unmount } = run()
    const markDone = button(t('endurance.markDone'))
    act(() => {
      markDone.click()
      markDone.click()
    })
    expect(backend.mutate).toHaveBeenCalledOnce()
    unmount()
    window.history.replaceState(null, '', '/goals')
    await act(async () => answer({ isCompleted: true, isGone: false }))
    expect(window.location.pathname).toBe('/goals')
  })

  it('starts the next round empty, also when that comes before the answer', async () => {
    let answer = (_: object) => {}
    backend.mutate.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)))
    const { rerender, unmount } = run()
    const pulse = () => screen.getByRole('spinbutton', { name: t('endurance.totals.pulse') })
    await userEvent.type(pulse(), '150')
    await userEvent.click(button(t('endurance.markDone')))
    backend.page = { ...(backend.page as object), current: '2', shown: '2' }
    rerender(<Workout id="t1" clientId={'u2' as Id<'users'>} />)
    expect(pulse()).toHaveValue(null)
    await act(async () => answer({ isCompleted: true, isGone: false }))
    expect(window.location.pathname).toBe('/')
    unmount()
    run({}, { current: '2', shown: '2' })
    expect(pulse()).toHaveValue(null)
    await userEvent.click(button(t('endurance.markDone')))
    expect(backend.mutate.mock.calls[1][1]).toMatchObject({ step: '2', done: { planned: PARTS } })
    expect(backend.mutate.mock.calls[1][1].done.pulse).toBeUndefined()
  })

  it('is not marked as done with a number that can’t be true', async () => {
    run()
    const pulse = screen.getByRole('spinbutton', { name: t('endurance.totals.pulse') })
    await userEvent.type(pulse, '999')
    const invalid = vi.fn()
    pulse.addEventListener('invalid', invalid)
    await userEvent.click(button(t('endurance.markDone')))
    // The browser says what is wrong.
    expect(invalid).toHaveBeenCalled()
    expect(backend.mutate).not.toHaveBeenCalled()
    await userEvent.click(button(t('endurance.startTimer')))
    expect(window.location.pathname).toBe('/trainings/t1')
    await userEvent.clear(pulse)
    await userEvent.type(pulse, '150{Enter}')
    // Enter only closes the phone's keyboard.
    expect(backend.mutate).not.toHaveBeenCalled()
    await userEvent.click(button(t('endurance.markDone')))
    expect(backend.mutate.mock.calls[0][1].done).toEqual({ planned: PARTS, pulse: 150 })
  })

  it('says when it is saved without being completed', async () => {
    backend.mutate.mockResolvedValue({ isCompleted: false, isGone: true })
    const { unmount } = run()
    await userEvent.click(button(t('endurance.markDone')))
    expect(screen.getByRole('status')).toHaveTextContent('Wynik zapisany. Trening nie jest już w planie.')
    await userEvent.click(button(t('workout.home')))
    expect(window.location.pathname).toBe('/')
    unmount()
    window.history.replaceState(null, '', '/trainings/t1')
    backend.mutate.mockResolvedValue({ isCompleted: false, isGone: false })
    run()
    await userEvent.click(button(t('endurance.markDone')))
    expect(screen.getByRole('status')).toHaveTextContent(/^Wynik zapisany\.$/)
  })

  it('can only be looked at when the cycle is over', () => {
    run({}, { current: null })
    expect(screen.queryByRole('button', { name: t('endurance.markDone') })).toBeNull()
  })

  it('shows how it went once completed, and lets a part be corrected', async () => {
    const parts = [{ seconds: 600 }, { seconds: 360, meters: 1250, pulse: 164, restSeconds: 120 }, null]
    const done = { date: '2026-01-13', planned: PARTS, parts, ...totalsOf(parts) }
    run({ done }, {}, { decision: { isSkipped: false, date: '2026-01-13' } })
    expect(screen.queryByText(t('endurance.withoutTimer'))).toBeNull()
    const each = screen.getByRole('heading', { name: t('endurance.eachPart') }).closest('section')!
    expect(within(each).getAllByRole('listitem')).toHaveLength(2)
    await userEvent.click(within(each).getByRole('button', { name: /Interwał 1/ }))
    slider(t('endurance.totals.pulse')).focus()
    await userEvent.keyboard('{ArrowRight}')
    await userEvent.click(button(t('client.save')))
    const [name, args] = backend.mutate.mock.calls[0]
    expect(name).toBe('endurance:save')
    expect(args).toMatchObject({ step: '1', date: '2026-01-13', isComplete: false })
    expect(args.done.parts).toEqual([{ seconds: 600 }, { seconds: 360, meters: 1250, pulse: 165, restSeconds: 120 }, null])
  })

  it('can’t be changed while a correction is saved, and forgets what was wrong with it once it is changed', async () => {
    const parts = [{ seconds: 600 }, { seconds: 360, meters: 1250, pulse: 164, restSeconds: 120 }, null]
    run({ done: { date: '2026-01-13', planned: PARTS, parts, ...totalsOf(parts) } }, {}, { decision: { isSkipped: false, date: '2026-01-13' } })
    await userEvent.click(button(new RegExp('Interwał 1')))
    let refuse = () => {}
    backend.mutate.mockReturnValueOnce(new Promise((_, reject) => (refuse = () => reject(new ConvexError({ code: 'INVALID_RESULT' })))))
    await userEvent.click(button(t('client.save')))
    const pulse = slider(t('endurance.totals.pulse'))
    expect(pulse.closest('[inert]')).not.toBeNull()
    await act(async () => refuse())
    expect(screen.getByRole('alert')).toHaveTextContent('Dystans jest za długi')
    expect(pulse.closest('[inert]')).toBeNull()
    pulse.focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows how it went in the step the address says', () => {
    window.history.replaceState(null, '', '/trainings/t1/done?step=1')
    run()
    expect(backend.asked[0]).toMatchObject({ step: '1' })
    expect(screen.getByText(t('endurance.noResult'))).toBeVisible()
  })
})

describe('endurance at the end of a strength training', () => {
  const section = (endurance: object = {}, fields: object = {}) =>
    open({ exercises: [EXERCISE], endurance: { parts: EASY, done: null, last: null, ...endurance } }, fields)

  it('is the last card, counted like the others', () => {
    section()
    expect(screen.getByRole('heading', { level: 2, name: t('endurance.short') })).toBeVisible()
    expect(screen.getByText(t('workout.exercise', { number: 2, all: 2 }))).toBeInTheDocument()
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '1')
  })

  it('is saved without completing the training, then comes the end', async () => {
    section()
    await userEvent.click(button(t('endurance.done')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('endurance:save', {
      id: 't1',
      step: '1',
      date: today(),
      done: { planned: EASY },
      isComplete: false,
    })
    expect(button(t('workout.complete'))).toBeVisible()
  })

  it('is not done with a number that can’t be true', async () => {
    section()
    await userEvent.type(screen.getByRole('spinbutton', { name: t('endurance.totals.pulse') }), '999')
    await userEvent.click(button(t('endurance.done')))
    expect(backend.mutate).not.toHaveBeenCalled()
    expect(button(t('endurance.done'))).toBeVisible()
  })

  it('can be skipped, and gone back to', async () => {
    section()
    await userEvent.click(button(t('workout.skip')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('trainings:skipItem', { id: 't1', step: '1', item: 'endurance' })
    await userEvent.click(button(t('workout.previous')))
    expect(screen.getByRole('heading', { level: 2, name: t('endurance.short') })).toBeVisible()
  })

  it('opens at the end when everything is done', () => {
    section({ done: { date: today(), planned: EASY } })
    expect(button(t('workout.complete'))).toBeVisible()
  })

  it('is enough for a training without exercises', () => {
    open({ endurance: { parts: EASY, done: null, last: null } })
    expect(screen.getByRole('heading', { level: 2, name: t('endurance.short') })).toBeVisible()
    expect(screen.queryByRole('button', { name: t('workout.previous') })).toBeNull()
  })
})

describe('endurance that was moved among the exercises', () => {
  const NOT_DONE = { ...EXERCISE, id: 'e2', name: 'Plank', done: null }
  const LAST = { ...EXERCISE, id: 'e3', name: 'RDL', done: null }
  const moved = (exercises: unknown[], enduranceAt: number, done: object | null = null) =>
    open({ exercises, enduranceAt, endurance: { parts: EASY, done, last: null } })
  const card = () => screen.getByRole('heading', { level: 2, name: new RegExp(`^(Dipy|Plank|RDL|${t('endurance.short')})$`) })
  const DONE = { date: today(), planned: EASY }

  it('has its card in that place, between the one before and the next', async () => {
    moved([EXERCISE, NOT_DONE, LAST], 1)
    expect(card()).toHaveTextContent(t('endurance.short'))
    expect(screen.getByText(t('workout.exercise', { number: 2, all: 4 }))).toBeInTheDocument()
    await userEvent.click(button(t('workout.previous')))
    expect(card()).toHaveTextContent('Dipy')
    await userEvent.click(button(t('workout.next')))
    await userEvent.click(button(t('workout.skip')))
    expect(card()).toHaveTextContent('Plank')
    await userEvent.click(button(t('workout.previous')))
    expect(card()).toHaveTextContent(t('endurance.short'))
  })

  it('can be the first', async () => {
    moved([NOT_DONE, LAST], 0)
    expect(card()).toHaveTextContent(t('endurance.short'))
    expect(screen.queryByRole('button', { name: t('workout.previous') })).toBeNull()
    await userEvent.click(button(t('endurance.done')))
    expect(card()).toHaveTextContent('Plank')
  })

  it('goes on to the next exercise still to do', async () => {
    moved([NOT_DONE, EXERCISE, LAST], 1)
    await userEvent.click(button(t('workout.skip')))
    await userEvent.click(button(t('endurance.done')))
    expect(card()).toHaveTextContent('RDL')
  })

  it('has its place in the list beside the card', async () => {
    moved([NOT_DONE, LAST], 1, DONE)
    const list = screen.getByRole('navigation', { name: t('workout.exercises'), hidden: true })
    const names = within(list).getAllByRole('button', { hidden: true })
    expect(names.map((each) => each.textContent)).toEqual([expect.stringContaining('Plank'), t('endurance.short'), expect.stringContaining('RDL')])
    await userEvent.click(names[1]!)
    expect(card()).toHaveTextContent(t('endurance.short'))
  })
})
