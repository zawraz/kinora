import { act, cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '../test/t'
import { Review } from './Review'
import { CoachToast } from './CoachToast'

const backend = vi.hoisted(() => ({ queries: {} as Record<string, unknown>, asked: {} as Record<string, unknown>, mutate: vi.fn() }))
vi.mock('convex/react', () => ({
  useQuery: (query: FunctionReference<'query'>, args: unknown) => {
    const name = getFunctionName(query)
    backend.asked[name] = args
    return backend.queries[name]
  },
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) =>
    backend.mutate(getFunctionName(mutation), args),
}))

const STEP = {
  id: 's1',
  place: { number: 1, all: 4, mesocycle: null },
  finishedOn: '2026-01-05',
  trainings: [
    { name: 'Trening A', date: '2026-01-04', isSkipped: false },
    { name: 'Trening B', date: '2026-01-05', isSkipped: true },
  ],
}
/** Shows what has changed in the backend since. */
let refresh: () => void
const show = (pending: object = {}, client: object = {}) => {
  backend.queries['reviews:pending'] = {
    id: 'u2', name: 'Marek', kind: 'simple', steps: [STEP], endurance: [], changes: [], cycleFrom: '2026-01-01', programFrom: '', ...pending,
  }
  backend.queries['trainings:ofClient'] = { id: 'u2', steps: [{ key: '1', trainings: 1 }], trainings: [{ id: 't1' }], current: '2', draft: null, next: null, ...client }
  const { rerender } = render(<Review clientId="u2" />)
  refresh = () => rerender(<Review clientId="u2" />)
}
const button = (name: string) => screen.getByRole('button', { name })

beforeEach(() => {
  const results = [{ id: 'r1', date: '2026-01-04', sets: [{ amount: 8, kg: 50 }] }, { id: 'r2', date: '2026-01-05', sets: [{ amount: 8, kg: 60 }] }]
  backend.queries = {
    'coachings:board': [
      { id: 'u2', name: 'Marek', hasPlan: true, steps: 4 },
      { id: 'u3', name: 'Ewa', hasPlan: true, steps: 6 },
      { id: 'u4', name: 'Nowy', hasPlan: false, steps: 1 },
    ],
    'programs:earlier': [
      { id: 'p0', name: null, startedOn: '2025-11-03', cycle: { kind: 'simple', repeats: 4 }, trainings: ['FBW'] },
    ],
    'comments:fresh': [],
    'programs:templates': [{ id: 'p1', name: 'Siła', cycle: { kind: 'simple', repeats: 4 }, trainings: ['Góra'] }],
    'reviews:progress': {
      completed: 3, skipped: 1, sets: 12, bodyParts: [], exercises: [{ id: 'e1', name: 'RDL', measure: 'reps', results }],
    },
  }
  backend.mutate.mockReset().mockResolvedValue('p9')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  window.history.replaceState(null, '', '/clients/u2/review')
})

it('shows the round and the progress over a chosen time', async () => {
  show()
  expect(screen.getByText('Cykl 1 z 4, ukończony 5 stycznia 2026')).toBeInTheDocument()
  expect(screen.getByText('Trening B').closest('li')).toHaveTextContent('pominięty 5 sty')
  expect(screen.getByText('z 50 na 60 kg')).toBeInTheDocument()
  const asked = () => backend.asked['reviews:progress']
  const from = () => (asked() as { from: string }).from
  expect(from()).toBe('2026-01-01')
  await userEvent.click(button(t('cycle.this.simple')))
  expect(asked()).toMatchObject({ step: 's1' })
  await userEvent.click(button(t('review.spans.ever')))
  expect(asked()).toEqual({ clientId: 'u2', from: '' })
})

it('shows the step the client is at when none waits, a week in a periodized plan', async () => {
  show({ steps: [], kind: 'periodized' })
  expect(screen.queryByRole('button', { name: t('cycle.this.simple') })).not.toBeInTheDocument()
  await userEvent.click(button(t('cycle.this.periodized')))
  expect(backend.asked['reviews:progress']).toMatchObject({ step: null })
})

describe('the endurance of a review', () => {
  const PARTS = [{ role: 'main', level: 'easy', seconds: 1200 }]
  const done = { id: 'd1', date: '2026-01-04', planned: PARTS, meters: 5000, seconds: 1500, pulse: 150 }
  const none = { completed: 1, skipped: 0, sets: 0, bodyParts: [], exercises: [] }

  it('has a line for each training, which leads to how it went', async () => {
    backend.queries['reviews:progress'] = { ...none, hasEndurance: true }
    show({
      endurance: [
        { trainingId: 't1', step: '1', name: 'Bieg', isInPlan: true, done },
        { trainingId: 't2', step: '1', name: 'Rower', isInPlan: false, done: { ...done, id: 'd2', meters: undefined, pulse: undefined } },
      ],
    })
    expect(screen.queryByText(t('review.nothing'))).not.toBeInTheDocument()
    const line = screen.getByRole('button', { name: /^Bieg/ })
    for (const fact of ['5,0 km', '25 min', '5:00 /km', '150 bpm']) expect(line).toHaveTextContent(fact)
    // Its screen is about the plan, where this one no longer is.
    expect(screen.queryByRole('button', { name: /Rower/ })).toBeNull()
    expect(screen.getByText('Rower').closest('li')).toHaveTextContent(/25 min/)
    await userEvent.click(line)
    expect(window.location.pathname + window.location.search).toBe('/clients/u2/endurance/t1/done?step=1')
  })

  it('is no lack of results without a step to review either', () => {
    backend.queries['reviews:progress'] = { ...none, hasEndurance: true }
    show({ steps: [] })
    expect(screen.queryByText(t('review.nothing'))).not.toBeInTheDocument()
    expect(screen.queryByRole('img', { name: t('review.nothing') })).not.toBeInTheDocument()
  })
})

describe('the exercises of a review', () => {
  const results = [{ id: 'r1', date: '2026-01-04', sets: [{ amount: 8, kg: 50 }] }, { id: 'r2', date: '2026-01-05', sets: [{ amount: 8, kg: 60 }] }]
  const exercise = (name: string, count = 2) => ({ id: name, name, measure: 'reps', results: results.slice(0, count) })
  const progressOf = (...exercises: object[]) => {
    backend.queries['reviews:progress'] = { completed: 3, skipped: 1, sets: 12, bodyParts: [], exercises }
    show()
  }
  const row = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })
  const open = () => screen.getAllByRole('button', { expanded: true }).map(({ textContent }) => textContent!.slice(0, 3))

  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia
  })

  it('are closed at first, and several can be open', async () => {
    progressOf(exercise('RDL'), exercise('Row'))
    expect(row('RDL')).toHaveAccessibleName(/^RDL\s*Ciężar\s*z 50 na 60 kg$/)
    expect(screen.queryAllByRole('button', { expanded: true })).toEqual([])
    await userEvent.click(row('RDL'))
    await userEvent.click(row('Row'))
    expect(open()).toEqual(['RDL', 'Row'])
    await userEvent.click(row('RDL'))
    expect(open()).toEqual(['Row'])
  })

  it('are open one at a time on a phone', async () => {
    window.matchMedia = (() => ({
      matches: true, addEventListener: () => {}, removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia
    progressOf(exercise('RDL'), exercise('Row'))
    await userEvent.click(row('RDL'))
    await userEvent.click(row('Row'))
    expect(open()).toEqual(['Row'])
    await userEvent.click(row('Row'))
    expect(screen.queryAllByRole('button', { expanded: true })).toEqual([])
  })

  it('have nothing to open after a single result', () => {
    progressOf(exercise('RDL', 1))
    expect(screen.getByText('RDL')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /RDL/ })).not.toBeInTheDocument()
  })
})

it('names the mesocycle a week belongs to', () => {
  show({ steps: [{ ...STEP, place: { number: 5, all: 12, mesocycle: 'Siła' } }] })
  expect(screen.getByText('Tydzień 5 z 12 (Siła), ukończony 5 stycznia 2026')).toBeInTheDocument()
})

it('finishes with nothing to add, or with remarks', async () => {
  show()
  await userEvent.click(button(t('review.finishWell')))
  expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('reviews:finish', { clientId: 'u2', stepId: 's1', text: '' })
  expect(window.location.pathname).toBe('/')
  await userEvent.type(screen.getByLabelText(t('review.remarks')), 'Więcej snu')
  await userEvent.click(button(t('review.finish')))
  expect(backend.mutate).toHaveBeenLastCalledWith('reviews:finish', { clientId: 'u2', stepId: 's1', text: 'Więcej snu' })
})

it('keeps a half-typed reply to a comment that the client settles meanwhile', async () => {
  backend.queries['comments:fresh'] = [
    { id: 'c1', text: 'Boli kolano', authorName: 'Marek', at: 0, training: 'Trening A', exercise: 'RDL', canReply: true },
  ]
  show()
  await userEvent.click(button(t('comments.reply')))
  await userEvent.type(screen.getByLabelText(t('comments.yourReply')), 'Mniej')
  backend.queries['comments:fresh'] = []
  refresh()
  await userEvent.type(screen.getByLabelText(t('comments.yourReply')), ' kg')
  await userEvent.click(button(t('client.save')))
  expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('comments:reply', { to: 'c1', text: 'Mniej kg' })
  expect(screen.queryByText('Boli kolano')).not.toBeInTheDocument()
})

it('stays for the next round of the same client, and keeps the remarks when saving fails', async () => {
  backend.mutate.mockRejectedValueOnce(new Error('offline'))
  show({ steps: [STEP, { ...STEP, id: 's2' }] })
  await userEvent.type(screen.getByLabelText(t('review.remarks')), 'Super')
  await userEvent.click(button(t('review.finish')))
  expect(screen.getByRole('alert')).toHaveTextContent(t('client.failed'))
  expect(screen.getByLabelText(t('review.remarks'))).toHaveValue('Super')
  await userEvent.click(button(t('review.finish')))
  expect(window.location.pathname).toBe('/clients/u2/review')
})

it('leaves whoever went elsewhere while it was being finished where they are, and takes no typing meanwhile', async () => {
  let answer = () => {}
  backend.mutate.mockReturnValueOnce(new Promise<null>((resolve) => (answer = () => resolve(null))))
  show()
  cleanup()
  render(<Review clientId="u2" />)
  await userEvent.type(screen.getByLabelText(t('review.remarks')), 'Super')
  await userEvent.click(button(t('review.finish')))
  expect(screen.getByLabelText(t('review.remarks'))).toHaveAttribute('readonly')
  cleanup()
  await act(async () => answer())
  expect(window.location.pathname).toBe('/clients/u2/review')
})

it('is done also when the finished round is gone before the answer comes', async () => {
  let answer = () => {}
  backend.mutate.mockReturnValueOnce(new Promise<null>((resolve) => (answer = () => resolve(null))))
  show()
  await userEvent.click(button(t('review.finishWell')))
  backend.queries['reviews:pending'] = { ...(backend.queries['reviews:pending'] as object), steps: [] }
  refresh()
  await act(async () => answer())
  expect(window.location.pathname).toBe('/')
})

it('starts the next cycle as a copy, or another plan', async () => {
  show({}, { current: null })
  expect(screen.getByText(t('review.over'))).toBeInTheDocument()
  await userEvent.click(button(t('plans.replace')))
  await userEvent.click(screen.getByRole('button', { name: /^Siła/ }))
  expect(backend.mutate).toHaveBeenLastCalledWith('programs:prepare', { clientId: 'u2', from: { kind: 'plan', id: 'p1' } })
  await userEvent.click(button(t('plans.extend')))
  expect(backend.mutate).toHaveBeenLastCalledWith('programs:prepare', { clientId: 'u2', from: { kind: 'client', clientId: 'u2' } })
  expect(window.location.pathname).toBe('/plans/p9')
})

it('starts another plan from another client’s, or from nothing', async () => {
  show()
  await userEvent.click(button(t('plans.replace')))
  expect(screen.queryByRole('button', { name: /^(Marek|Nowy)/ })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: /^Ewa/ }))
  expect(backend.mutate).toHaveBeenLastCalledWith('programs:prepare', { clientId: 'u2', from: { kind: 'client', clientId: 'u3' } })
  await userEvent.click(screen.getByRole('button', { name: /^Plan od 3 listopada 2025/ }))
  expect(backend.mutate).toHaveBeenLastCalledWith('programs:prepare', { clientId: 'u2', from: { kind: 'plan', id: 'p0' } })
  await userEvent.click(button(t('plans.fromScratch')))
  expect(backend.mutate).toHaveBeenLastCalledWith('programs:prepare', { clientId: 'u2', from: { kind: 'scratch' } })
})

it('goes on with a plan already being prepared instead of starting another', () => {
  show({}, { draft: 'p5' })
  expect(button(t('plans.finishDraft'))).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: t('plans.extend') })).not.toBeInTheDocument()
})

it('tells the client the newest remarks and what was changed, until they close it', async () => {
  localStorage.clear()
  const REVIEW = { id: 'v1', coachName: 'Ola', at: 0, text: '', place: { number: 2, all: 4, mesocycle: null }, changes: [] }
  backend.queries['reviews:mine'] = [
    { ...REVIEW, text: 'Świetnie', changes: [{ kind: 'removed', what: 'exercise', name: 'Dipy' }, { kind: 'added', what: 'plan', name: '' }] },
    { ...REVIEW, id: 'v0', text: 'Starsze' },
  ]
  const { unmount } = render(<CoachToast />)
  expect(screen.getByRole('status')).toHaveTextContent(t('review.fromCoach'))
  expect(screen.getByText('Świetnie')).toBeInTheDocument()
  expect(screen.getByText('Usunięte ćwiczenie: Dipy')).toBeInTheDocument()
  expect(screen.getByText(t('review.plan'))).toBeInTheDocument()
  expect(screen.queryByText('Starsze')).not.toBeInTheDocument()

  await userEvent.click(button(t('sheet.close')))
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  unmount()
  // Closed stays closed, until the coach writes again.
  render(<CoachToast />)
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  backend.queries['reviews:mine'] = [{ ...REVIEW, id: 'v2' }]
  render(<CoachToast />)
  expect(screen.getByText(t('review.allWell'))).toBeInTheDocument()
})

it('says that a review is by a former coach once they have deleted their account', () => {
  localStorage.clear()
  backend.queries['reviews:mine'] = [{ id: 'v3', coachName: null, isAuthorGone: true, at: 0, text: 'Świetnie', place: null, changes: [] }]
  render(<CoachToast />)
  expect(screen.getByText('Były trener')).toBeInTheDocument()
})

it('tells the client what was changed once the plan is saved, one notice at a time with the newest first', async () => {
  localStorage.clear()
  backend.queries['reviews:mine'] = [{ id: 'v4', coachName: 'Ola', isAuthorGone: false, at: 1, text: 'Świetnie', place: null, changes: [] }]
  backend.queries['savedPlans:newest'] = { id: 's1', coachName: 'Ola', isAuthorGone: false, at: 2, changes: [{ kind: 'changed', what: 'exercise', name: 'Dipy' }] }
  const { unmount } = render(<CoachToast />)
  expect(screen.getByRole('status')).toHaveTextContent(t('unsaved.changed'))
  expect(screen.getByText('Zmienione ćwiczenie: Dipy')).toBeInTheDocument()
  await userEvent.click(button(t('sheet.close')))
  expect(screen.getByRole('status')).toHaveTextContent('Świetnie')
  await userEvent.click(button(t('sheet.close')))
  unmount()
  render(<CoachToast />)
  expect(screen.queryByRole('status')).not.toBeInTheDocument()
  delete backend.queries['savedPlans:newest']
})
