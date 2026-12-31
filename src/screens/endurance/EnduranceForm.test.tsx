import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { ConvexError } from 'convex/values'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Part } from '../../../convex/model/endurance'
import { keptDraft, usePath } from '../../lib/path'
import { waitUntilArmed } from '../../test/armed'
import { t } from '../../test/t'
import { Client } from '../client/Client'
import { TestHint } from './TestHint'

const backend = vi.hoisted(() => ({ queries: {} as Record<string, unknown>, mutate: vi.fn() }))
vi.mock('convex/react', () => ({
  useQuery: (query: FunctionReference<'query'>, args: unknown) => (args === 'skip' ? undefined : backend.queries[getFunctionName(query)]),
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))

const INTERVALS: Part = {
  role: 'main',
  level: 'threshold',
  seconds: 360,
  pulse: { from: 162, to: 168 },
  intervals: { count: 5, restSeconds: 120, rest: 'walk' },
}
const PARTS: Part[] = [{ role: 'warmUp', level: 'easy', seconds: 600 }, INTERVALS, { role: 'coolDown', level: 'easy', seconds: 480 }]
const STRENGTH = {
  id: 't1',
  name: 'Trening A',
  color: 'b',
  decision: null,
  hasComments: false,
  exercises: [{ id: 'e1', name: 'RDL', sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts: [], results: [], hasComments: false }],
}
const RUN = { id: 't2', name: 'Bieg', color: 'a', decision: null, hasComments: false, exercises: [], kind: 'endurance', endurance: { parts: PARTS, done: null, last: null } }

/** The coach's screens of a client, drawn again when the address changes. */
function Screen() {
  usePath()
  return <Client id="u2" />
}
const open = (trainings: unknown[] = [STRENGTH], path = '/clients/u2/plan') => {
  backend.queries['trainings:ofClient'] = {
    id: 'u2',
    name: 'Marek Zieliński',
    viewer: 'coach',
    cycle: { kind: 'simple', repeats: 2 },
    steps: ['1', '2'].map((key) => ({ key, finishedOn: null, trainings: trainings.length })),
    current: '1',
    shown: '1',
    draft: null,
    next: null,
    summary: null,
    trainings,
    week: { sets: 0, bodyParts: [] },
  }
  window.history.replaceState(null, '', path)
  return render(<Screen />)
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const sheet = () => screen.queryByRole('dialog')
const ruler = (name: string) => screen.getByRole('slider', { name: t('workout.ruler', { what: name }) })
const time = () => t('endurance.quantities.time')
const count = () => t('endurance.quantities.count')
const pulse = (which: 'pulseFrom' | 'pulseTo') => `${t('endurance.quantities.pulse')}, ${t(`endurance.${which}`).toLowerCase()}`
const save = () => userEvent.click(button(t('endurance.addToPlan')))

beforeEach(() => {
  backend.queries = { 'endurance:last': null }
  backend.mutate.mockReset().mockResolvedValue('t9')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('a new endurance training', () => {
  it('starts as a copy of the last one, changed before it is added', async () => {
    backend.queries['endurance:last'] = { trainingId: 't0', name: 'Bieg progowy', parts: PARTS, date: '2026-01-06' }
    open()
    await userEvent.click(button(t('client.addTraining')))
    // Strength asks for nothing more than it did.
    expect(screen.queryByText(t('endurance.startFrom'))).not.toBeInTheDocument()
    await userEvent.click(button(t('endurance.kinds.endurance')))
    expect(screen.getByLabelText(t('client.trainingName'))).toHaveValue('Bieg progowy')
    expect(screen.getByRole('dialog')).toHaveTextContent('5 × 6 min na progu, 6 stycznia')
    await userEvent.click(button(t('endurance.next')))

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('endurance.title'))
    expect(screen.getByText('Marek Zieliński, runda 1 z 2')).toBeInTheDocument()
    expect(screen.getByLabelText(t('client.trainingName'))).toHaveValue('Bieg progowy')
    // One part is open; the others say what is in them.
    expect(screen.getAllByRole('slider', { name: t('workout.ruler', { what: time() }) })).toHaveLength(1)
    expect(button(new RegExp(t('endurance.roles.warmUp')))).toHaveTextContent('10 min')
    expect(ruler(count())).toHaveAttribute('aria-valuetext', `5, ${t('workout.lastTime')}: 5`)
    fireEvent.keyDown(ruler(count()), { key: 'ArrowRight' })
    await userEvent.click(button(t('endurance.restKinds.jog')))
    await save()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('endurance:create', {
      plan: { clientId: 'u2' },
      name: 'Bieg progowy',
      step: '1',
      from: 't0',
      parts: [PARTS[0], { ...INTERVALS, intervals: { count: 6, restSeconds: 120, rest: 'jog' } }, PARTS[2]],
    })
    expect(window.location.pathname).toBe('/clients/u2/plan')
  })

  it('has nothing to choose without a last one, and starts empty with rulers at rest', async () => {
    open()
    await userEvent.click(button(t('client.addTraining')))
    await userEvent.click(button(t('endurance.kinds.endurance')))
    expect(screen.queryByText(t('endurance.startFrom'))).not.toBeInTheDocument()
    await userEvent.type(screen.getByLabelText(t('client.trainingName')), 'Rower')
    await userEvent.click(button(t('endurance.next')))
    expect(ruler(time())).toHaveAttribute('aria-valuetext', '–')
    expect(ruler(time())).toHaveAttribute('aria-valuenow', '30')
    // The pulse rests by the level.
    for (const [level, rest] of [['easy', '140'], ['threshold', '165'], ['mas', '180']] as const) {
      await userEvent.click(button(t(`endurance.levels.${level}`)))
      expect(ruler(pulse('pulseFrom'))).toHaveAttribute('aria-valuenow', rest)
    }
    await userEvent.click(button(t('endurance.levels.easy')))
    await save()
    expect(backend.mutate).not.toHaveBeenCalled()
    fireEvent.keyDown(ruler(time()), { key: 'ArrowRight' })
    await save()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('endurance:create', {
      plan: { clientId: 'u2' },
      name: 'Rower',
      step: '1',
      from: undefined,
      parts: [{ role: 'main', level: 'easy', seconds: 31 * 60 }],
    })
  })

  it('goes by the client’s tests, and leads to them without losing what is filled in', async () => {
    const page = open([], '/clients/u2/endurance')
    Object.assign(backend.queries['trainings:ofClient'] as object, {
      tests: { threshold: { test: 'threshold', date: '2026-12-12', pulse: 168, pace: 285 } },
    })
    page.unmount()
    const again = render(<Screen />)
    expect(screen.queryByText(/bpm, /)).not.toBeInTheDocument()
    await userEvent.click(button(t('endurance.levels.threshold')))
    expect(screen.getByText('168 bpm, 4:45 /km').parentElement).toHaveTextContent('Marek, test 30 minut, 12 grudnia:')
    // Only a suggestion: the ruler rests there and stays empty.
    expect(ruler(pulse('pulseFrom'))).toHaveAttribute('aria-valuetext', '–')
    expect(ruler(pulse('pulseFrom'))).toHaveAttribute('aria-valuenow', '168')
    await userEvent.type(screen.getByLabelText(t('client.trainingName')), 'Próg')
    fireEvent.keyDown(ruler(time()), { key: 'ArrowRight' })
    await userEvent.click(button('Testy'))
    expect(window.location.pathname).toBe('/clients/u2/tests')
    again.unmount()
    await act(async () => {
      window.history.back()
      await new Promise((done) => window.addEventListener('popstate', done, { once: true }))
    })
    render(<Screen />)
    expect(screen.getByLabelText(t('client.trainingName'))).toHaveValue('Próg')
    await save()
    expect(backend.mutate).toHaveBeenCalledWith('endurance:create', expect.objectContaining({ name: 'Próg', parts: [{ role: 'main', level: 'threshold', seconds: 31 * 60 }] }))
    // Kept for that one time only.
    expect(window.history.state?.draft ?? null).toBeNull()
  })

  describe('quotes the test of the level that is being set', () => {
    const TESTS = {
      easy: { test: 'talk', date: '2026-12-05', pulse: 148, pace: 343 },
      threshold: { test: 'threshold', date: '2026-12-12', pulse: 168, pace: 285 },
    }
    /** The screen again, for a client with results. */
    const openTested = (trainings: unknown[], path: string) => {
      const page = open(trainings, path)
      Object.assign(backend.queries['trainings:ofClient'] as object, { tests: TESTS })
      page.unmount()
      render(<Screen />)
    }
    const expectThreshold = () => {
      expect(screen.getByText('168 bpm, 4:45 /km')).toBeInTheDocument()
      expect(screen.queryByText('148 bpm, 5:43 /km')).not.toBeInTheDocument()
    }

    it('with a complete warm-up beside unfinished intervals', async () => {
      openTested([], '/clients/u2/endurance')
      await userEvent.click(button(t('endurance.shapes.intervals')))
      await userEvent.click(button(t('endurance.addPart')))
      await userEvent.click(button(t('endurance.roles.warmUp')))
      fireEvent.keyDown(ruler(time()), { key: 'ArrowRight' })
      expectThreshold()
    })

    it('with only the start of the pulse range set', () => {
      const { pulse: _, ...withoutPulse } = INTERVALS
      openTested([{ ...RUN, endurance: { ...RUN.endurance, parts: [PARTS[0], withoutPulse] } }], '/clients/u2/endurance/t2?step=1')
      expectThreshold()
      fireEvent.keyDown(ruler(pulse('pulseFrom')), { key: 'ArrowRight' })
      expectThreshold()
    })

    it('in a section too', async () => {
      openTested([{ ...STRENGTH, endurance: { parts: [{ role: 'main', level: 'threshold', seconds: 1200 }], done: null, last: null } }], '/clients/u2/plan')
      await userEvent.click(within(screen.getByRole('region', { name: t('endurance.short') })).getByRole('button'))
      fireEvent.keyDown(ruler(pulse('pulseFrom')), { key: 'ArrowRight' })
      expectThreshold()
    })
  })

  it('has nothing about tests in a template, which is nobody’s', () => {
    const { container } = render(<TestHint plan={{ client: null, tests: {} }} level="easy" onLeave={() => {}} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('gets more parts, and opens the one that isn’t filled in', async () => {
    open([], '/clients/u2/endurance?step=1&name=Rower')
    fireEvent.keyDown(ruler(time()), { key: 'ArrowRight' })
    await userEvent.click(button(t('endurance.addPart')))
    await userEvent.click(button(t('endurance.roles.warmUp')))
    expect(screen.getByRole('heading', { name: t('endurance.roles.warmUp') })).toHaveFocus()
    // Left empty, and another part opened.
    await userEvent.click(button(new RegExp(t('endurance.roles.steady'))))
    await save()
    expect(screen.getByText(t('endurance.unfinished'))).toBeInTheDocument()
    expect(backend.mutate).not.toHaveBeenCalled()
    await userEvent.click(button(t('endurance.removePart', { name: t('endurance.roles.warmUp') })))
    await save()
    expect(backend.mutate.mock.lastCall![1]).toMatchObject({ parts: [{ role: 'main', seconds: 1860 }] })
  })

  it('takes a pulse range only whole and the right way round, and can lose it again', async () => {
    open([RUN], '/clients/u2/endurance/t2?step=1')
    const from = screen.getByLabelText(pulse('pulseFrom'))
    await userEvent.clear(from)
    await userEvent.type(from, '170')
    await userEvent.click(button(t('client.save')))
    expect(screen.getByText(t('endurance.pulseOrder'))).toBeInTheDocument()
    expect(backend.mutate).not.toHaveBeenCalled()
    for (const which of ['pulseFrom', 'pulseTo'] as const) await userEvent.click(button(t('ruler.clear', { what: pulse(which) })))
    await userEvent.click(button(t('client.save')))
    const { pulse: _, ...withoutPulse } = INTERVALS
    expect(backend.mutate).toHaveBeenLastCalledWith('endurance:update', { id: 't2', name: 'Bieg', parts: [PARTS[0], withoutPulse, PARTS[2]] })
  })

  it('stays with everything filled in when saving fails', async () => {
    backend.mutate.mockRejectedValue(new Error('offline'))
    open([RUN], '/clients/u2/endurance/t2?step=1')
    fireEvent.keyDown(ruler(count()), { key: 'ArrowRight' })
    await userEvent.click(button(t('client.save')))
    expect(screen.getByText(t('client.failed'))).toBeInTheDocument()
    expect(ruler(count())).toHaveAttribute('aria-valuenow', '6')
  })
})

describe('endurance in the plan', () => {
  it('has a card with its numbers, without exercises to add', async () => {
    open([STRENGTH, { ...RUN, endurance: { ...RUN.endurance, last: { id: 'x', date: '2026-01-06', planned: PARTS, meters: 9000, seconds: 2880 } } }])
    await userEvent.click(button('Bieg'))
    const card = within(screen.getByRole('heading', { name: 'Bieg' }).closest('article')!)
    expect(card.getByText('5 × 6 min na progu')).toBeInTheDocument()
    expect(card.getByText('56 min')).toBeInTheDocument()
    expect(card.getByText('162–168 bpm')).toBeInTheDocument()
    expect(card.getByText('9,0 km, 5:20 /km')).toBeInTheDocument()
    expect(card.queryByRole('button', { name: t('client.addExercise') })).not.toBeInTheDocument()
    await userEvent.click(card.getByRole('button', { name: t('client.changeTraining', { name: 'Bieg' }) }))
    expect(screen.getByLabelText(t('client.trainingName'))).toHaveValue('Bieg')
  })

  it('is removed from its form, after a question', async () => {
    open([RUN], '/clients/u2/endurance/t2?step=1')
    await userEvent.click(button(t('client.removeTraining')))
    await userEvent.click(button(t('client.removeTraining')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('trainings:remove', { id: 't2' })
    expect(window.location.pathname).toBe('/clients/u2/plan')
  })

  it('is added to a strength training as a section, and taken out', async () => {
    const { unmount } = open()
    await userEvent.click(button(t('endurance.addSection')))
    expect(within(sheet()!).getByRole('heading', { level: 2 })).toHaveTextContent(t('endurance.short'))
    // There is nothing to remove yet.
    expect(screen.queryByRole('button', { name: t('endurance.removeSection') })).not.toBeInTheDocument()
    fireEvent.keyDown(ruler(time()), { key: 'ArrowLeft' })
    await userEvent.click(button(t('client.save')))
    expect(sheet()).toBeNull()
    expect(window.location.pathname).toBe('/clients/u2/plan')
    expect(backend.mutate).toHaveBeenLastCalledWith('endurance:update', { id: 't1', parts: [{ role: 'main', level: 'easy', seconds: 1740 }] })
    unmount()

    open([{ ...STRENGTH, endurance: { parts: [{ role: 'main', level: 'easy', seconds: 1200 }], done: null, last: null } }])
    // The card is the button, as an exercise's is.
    await userEvent.click(within(screen.getByRole('region', { name: t('endurance.short') })).getByRole('button'))
    expect(ruler(time())).toHaveAttribute('aria-valuenow', '20')
    await userEvent.click(button(t('endurance.removeSection')))
    waitUntilArmed()
    await userEvent.click(button(t('endurance.removeSection')))
    expect(backend.mutate).toHaveBeenLastCalledWith('endurance:update', { id: 't1', parts: null })
    expect(sheet()).toBeNull()
  })

  it('in a section leads to the client’s tests, and is there again on the way back, in the same week', async () => {
    const page = open([{ ...STRENGTH, endurance: { parts: [{ role: 'main', level: 'easy', seconds: 1200 }], done: null, last: null } }])
    await userEvent.click(within(screen.getByRole('region', { name: t('endurance.short') })).getByRole('button'))
    fireEvent.keyDown(ruler(time()), { key: 'ArrowRight' })
    await userEvent.click(button('Testy'))
    expect(window.location.pathname).toBe('/clients/u2/tests')
    page.unmount()
    await act(async () => {
      window.history.back()
      await new Promise((done) => window.addEventListener('popstate', done, { once: true }))
    })
    expect(keptDraft()).toMatchObject({ step: '1' })
    render(<Screen />)
    expect(ruler(time())).toHaveAttribute('aria-valuenow', '21')
    // Kept for that one time only.
    expect(keptDraft()).toBeNull()
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('endurance:update', { id: 't1', parts: [{ role: 'main', level: 'easy', seconds: 1260 }] })
  })

  it('in a section has no screen of its own any more: an old address of it leads to the plan', async () => {
    open([STRENGTH], '/clients/u2/endurance/t1?step=1')
    await waitFor(() => expect(window.location.pathname).toBe('/clients/u2/plan'))
  })

  it.each([
    ['a training', RUN, 'client.changeTraining', 'Bieg', 'endurance.tooLong'],
    ['a section', { ...STRENGTH, endurance: { parts: [{ role: 'main', level: 'easy', seconds: 1200 }], done: null, last: null } }, undefined, undefined, 'client.failed'],
  ] as const)('of %s can’t be changed while it is saved, and forgets what was wrong with it once it is changed', async (_, training, opener, name, problem) => {
    open([training])
    await userEvent.click(
      opener ? button(t(opener, { name })) : within(screen.getByRole('region', { name: t('endurance.short') })).getByRole('button'),
    )
    let refuse = () => {}
    backend.mutate.mockReturnValueOnce(new Promise((_, reject) => (refuse = () => reject(new ConvexError({ code: 'INVALID_PARTS' })))))
    await userEvent.click(button(t('client.save')))
    const slider = ruler(time())
    expect(slider.closest('[inert]')).not.toBeNull()
    expect(screen.getByRole('group', { name: t('endurance.shape') }).closest('[inert]')).not.toBeNull()
    await act(async () => refuse())
    expect(slider.closest('[inert]')).toBeNull()
    expect(screen.getByText(t(problem))).toBeInTheDocument()
    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    expect(screen.queryByText(t(problem))).not.toBeInTheDocument()
  })

  it('says so when the training is gone', async () => {
    open([], '/clients/u2/endurance/t2?step=1')
    expect(screen.getByText(t('endurance.notFound'))).toBeInTheDocument()
    await act(async () => button(t('client.back')).click())
    expect(window.location.pathname).toBe('/clients/u2/plan')
  })
})
