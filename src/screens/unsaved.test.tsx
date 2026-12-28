import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { ConvexError } from 'convex/values'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../../convex/_generated/dataModel'
import type { PlanView } from '../lib/plan'
import type { Training } from '../lib/progress'
import { today } from '../lib/dates'
import { forgetDrafts, hasUnsaved } from '../lib/unsaved'
import { t } from '../test/t'
import { CommentForm } from './client/Comments'
import { Measurements } from './client/Measurements'
import { WriteRemark } from './client/WriteRemark'
import { EnduranceForm } from './endurance/EnduranceForm'
import { SectionForm } from './endurance/SectionForm'
import { ClientHome } from './ClientHome'
import { SkipTraining } from './client/SkipTraining'
import { Notebook } from './Notebook'
import { Report } from './report/Report'
import { Review } from './Review'
import { ChangeOwnTest, OwnTestForm } from './tests/OwnTestForm'
import { ClientTests, Tests } from './tests/Tests'
import { Workout } from './Workout'

const backend = vi.hoisted(() => ({ queries: {} as Record<string, unknown>, mutate: vi.fn() }))
vi.mock('convex/react', async (original) => ({
  ...(await original<object>()),
  useQuery: (query: FunctionReference<'query'>, args: unknown) => {
    const name = getFunctionName(query)
    return args === 'skip' ? undefined : name in backend.queries ? backend.queries[name] : null
  },
  usePaginatedQuery: () => ({ results: [], status: 'Exhausted', loadMore: vi.fn() }),
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))

const id = 'u2' as Id<'users'>
const at = (path: string) => window.history.replaceState(null, '', path)
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }))
const type = (label: string, text: string) => fireEvent.change(screen.getByLabelText(label), { target: { value: text } })
/** Shows a form, which has nothing unsaved until something is entered in it. */
const show = (form: ReactNode) => {
  const { unmount } = render(form)
  expect(hasUnsaved()).toBe(false)
  return unmount
}

beforeEach(() => {
  at('/')
  backend.queries = {}
  backend.mutate.mockReset().mockResolvedValue(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => void vi.useRealTimers())

// Else a new version of the app would reload the page under what is typed.
describe('something entered and not saved is said to be', () => {
  it('in a comment, until it is as before or closed', () => {
    show(<CommentForm label="A" initial="X" onSave={async () => {}} onDone={() => {}} />)
    type('A', 'XY')
    expect(hasUnsaved()).toBe(true)
    type('A', 'X')
    expect(hasUnsaved()).toBe(false)
    type('A', '')
    expect(hasUnsaved()).toBe(true)
    cleanup()
    expect(hasUnsaved()).toBe(false)
  })

  it('in a remark, until it is sent', async () => {
    show(<WriteRemark clientId={id} onSent={() => {}} />)
    type(t('remarks.yours'), 'X')
    expect(hasUnsaved()).toBe(true)
    await press(t('remarks.send'))
    expect(hasUnsaved()).toBe(false)
  })

  it('in the notebook, until it is added', async () => {
    backend.queries['notebook:mine'] = { items: [], hasMoreTicked: false, newestTickedAt: null }
    show(<Notebook />)
    type(t('notebook.new'), 'X')
    expect(hasUnsaved()).toBe(true)
    await press(t('notebook.add'))
    expect(hasUnsaved()).toBe(false)
  })

  it('in a test of the coach’s own, new or changed', () => {
    const own = { id: 'o1', name: 'A', how: 'B', measures: [{ what: 'distance', unit: 'm' }], decides: { what: 'distance', isLessBetter: false } }
    backend.queries['ownTests:list'] = [own]
    const actions = { home: '/clients/u2/tests', onSaved: () => {}, onRemoved: () => {} }
    for (const form of [<OwnTestForm key="new" {...actions} />, <ChangeOwnTest key="change" id="o1" {...actions} />]) {
      show(form)
      type(t('tests.name'), 'X')
      expect(hasUnsaved()).toBe(true)
      cleanup()
      expect(hasUnsaved()).toBe(false)
    }
  })

  it('in what is being added to a client’s tests, also while a test of the coach’s own is made', async () => {
    const own = { id: 'o1', name: 'A', how: 'B', measures: [{ what: 'distance', unit: 'm' }], decides: { what: 'distance', isLessBetter: false } }
    backend.queries = { 'weights:about': { id, name: 'Marek', firstName: 'Marek' }, 'tests:latest': [], 'ownTests:list': [own], 'clientTests:addable': { own: [own], takenOff: [] }, 'clientTests:takenOff': [] }
    at('/clients/u2/tests/own/o1')
    show(<ClientTests clientId="u2" userId={'u1' as Id<'users'>} />)
    type(t('tests.name'), 'AB')
    await press(t('tests.saveOwn'))
    // Chosen now, for a sheet that opens again on the way back.
    expect(hasUnsaved()).toBe(true)
  })

  describe('in endurance', () => {
    const PARTS = [{ role: 'main', level: 'easy', seconds: 1200 }]
    const plan = {
      of: { clientId: id }, viewer: 'coach', cycle: { kind: 'simple', repeats: 1 }, steps: [{ key: '1', finishedOn: null, trainings: 1 }],
      current: '1', shown: '1', trainings: [], tests: {},
    } as unknown as PlanView
    const training = (exercises: unknown[]) =>
      ({ id: 't1', name: 'Bieg', color: 'a', decision: null, hasComments: false, exercises, endurance: { parts: PARTS, done: null, last: null } }) as unknown as Training
    const minutes = () => screen.getByRole('slider', { name: t('workout.ruler', { what: t('endurance.quantities.time') }) })

    it('of its own', () => {
      show(<EnduranceForm plan={plan} training={training([])} start={{}} who="Marek" home="/" />)
      type(t('client.trainingName'), 'Bieg X')
      expect(hasUnsaved()).toBe(true)
      type(t('client.trainingName'), 'Bieg')
      expect(hasUnsaved()).toBe(false)
      fireEvent.keyDown(minutes(), { key: 'ArrowRight' })
      expect(hasUnsaved()).toBe(true)
    })

    it('at the end of a training', () => {
      show(<SectionForm plan={plan} training={training([])} who="Marek" home="/" />)
      fireEvent.keyDown(minutes(), { key: 'ArrowRight' })
      expect(hasUnsaved()).toBe(true)
    })
  })

  it('in a weight, also behind the sizes, until it is saved', async () => {
    backend.queries = { 'weights:last': 80, 'weights:graph': { points: [], isAll: true }, 'sizes:graph': { points: [], isAll: true } }
    at('/measurements')
    show(<Measurements clientId={id} />)
    type(t('weights.weight'), '81')
    expect(hasUnsaved()).toBe(true)
    await press(t('measurements.views.sizes'))
    expect(hasUnsaved()).toBe(true)
    await press(t('measurements.views.weight'))
    await press(t('client.save'))
    expect(hasUnsaved()).toBe(false)
  })

  it('in body measurements, also once the cards are left, until they are saved', async () => {
    backend.queries = { 'sizes:graph': { points: [], isAll: true } }
    at('/measurements/measure')
    const leave = show(<Measurements clientId={id} />)
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '100' } })
    expect(hasUnsaved()).toBe(true)
    leave()
    expect(hasUnsaved()).toBe(true)
    render(<Measurements clientId={id} />)
    await press(t('report.next'))
    for (let card = 1; card < 7; card++) await press(t('sizes.skip'))
    await press(t('client.save'))
    expect(hasUnsaved()).toBe(false)
  })

  it('in max lifts, also once the cards are left, until they are saved', async () => {
    backend.queries = { 'tests:latest': [], 'maxes:about': { how: null, exercises: [{ id: 'l1', name: 'Przysiad', bodyParts: ['quads'] }], others: [], points: [] }, 'maxes:heaviest': [] }
    at('/tests/max')
    const leave = show(<Tests clientId={id} />)
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '100' } })
    leave()
    expect(hasUnsaved()).toBe(true)
    render(<Tests clientId={id} />)
    await press(t('report.next'))
    await press(t('client.save'))
    expect(hasUnsaved()).toBe(false)
  })

  describe('in a weekly report', () => {
    const mine = (remark: string) => ({
      report: { answers: { wellbeing: 'good', recovery: 'mostly', sleepDuration: 7, sleepQuality: 'deep', diet: 'fullDiet', water: 2, digestion: 'fine' }, digestionDetails: '', remark },
      last: null,
    })
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-10T19:15') })
      backend.queries['reports:mine'] = mine('A')
    })

    it('until it is sent, but not for only turning the cards', async () => {
      const leave = show(<Report clientId={id} />)
      for (let card = 0; card < 3; card++) await press(t('report.next'))
      expect(hasUnsaved()).toBe(false)
      type(t('report.remark'), 'AB')
      expect(hasUnsaved()).toBe(true)
      leave()
      expect(hasUnsaved()).toBe(true)
      backend.queries['coachings:coach'] = { name: 'Jan' }
      render(<Report clientId={id} />)
      await press(t('report.send'))
      expect(hasUnsaved()).toBe(false)
    })

    it('until a newer one from another device takes its place', async () => {
      const other = 'u3' as Id<'users'>
      const { rerender } = render(<Report clientId={other} />)
      for (let card = 0; card < 3; card++) await press(t('report.next'))
      type(t('report.remark'), 'AB')
      backend.queries['reports:mine'] = mine('C')
      rerender(<Report clientId={other} />)
      expect(hasUnsaved()).toBe(false)
    })
  })

  it('in a review, also once it is left, until it is finished', async () => {
    backend.queries = {
      'reviews:pending': { id: 'u2', name: 'Marek', steps: [], endurance: [], changes: [], cycleFrom: '2026-01-01', programFrom: '' },
      'trainings:ofClient': { id: 'u2', steps: [], trainings: [], current: null, draft: null, next: null },
      'comments:fresh': [],
    }
    const leave = show(<Review clientId="u2" onDone={() => {}} />)
    type(t('review.remarks'), 'X')
    leave()
    expect(hasUnsaved()).toBe(true)
    render(<Review clientId="u2" onDone={() => {}} />)
    await press(t('review.finish'))
    expect(hasUnsaved()).toBe(false)
  })

  it('in how endurance went, also once it is left, until it is saved', async () => {
    backend.mutate.mockResolvedValue({ isCompleted: true, isGone: false })
    backend.queries['trainings:ofClient'] = {
      id: 'u2', name: 'Marek', viewer: 'client', cycle: { kind: 'simple', repeats: 2 }, steps: [{ key: '1', finishedOn: null, trainings: 1 }],
      current: '1', shown: '1', week: { sets: 0, bodyParts: [] }, paces: {},
      trainings: [{ id: 't1', name: 'Bieg', color: 'a', hasComments: false, decision: null, exercises: [], kind: 'endurance', endurance: { parts: [{ role: 'main', level: 'easy', seconds: 1200 }], done: null, last: null } }],
    }
    at('/trainings/t1')
    const leave = show(<Workout id="t1" clientId={id} />)
    fireEvent.change(screen.getByRole('spinbutton', { name: t('endurance.totals.pulse') }), { target: { value: '150' } })
    leave()
    expect(hasUnsaved()).toBe(true)
    render(<Workout id="t1" clientId={id} />)
    await press(t('endurance.markDone'))
    expect(backend.mutate).toHaveBeenCalledWith('endurance:save', expect.objectContaining({ date: today() }))
    await act(async () => {})
    expect(hasUnsaved()).toBe(false)
  })
})

// Else it would hold a new version back until the app is closed.
describe('a kept draft that nobody can get back to is forgotten', () => {
  describe('of how endurance went', () => {
    const PARTS = [{ role: 'main', level: 'easy', seconds: 1200 }]
    const page = (changes: object = {}, training: object = {}) => ({
      id: 'u2', name: 'Marek', viewer: 'client', cycle: { kind: 'simple', repeats: 2 },
      steps: [{ key: '1', finishedOn: null, trainings: 1 }, { key: '2', finishedOn: null, trainings: 1 }],
      current: '1', shown: '1', week: { sets: 0, bodyParts: [] }, paces: {},
      trainings: [{ id: 't1', name: 'Bieg', color: 'a', hasComments: false, decision: null, exercises: [], kind: 'endurance', endurance: { parts: PARTS, done: null, last: null }, ...training }],
      ...changes,
    })
    const pulse = () => screen.getByRole('spinbutton', { name: t('endurance.totals.pulse') })
    const showTraining = (training: object = {}) => {
      backend.queries['trainings:ofClient'] = page({}, training)
      at('/trainings/t1')
      return render(<Workout id="t1" clientId={id} />).unmount
    }
    const enter = () => {
      const leave = showTraining()
      fireEvent.change(pulse(), { target: { value: '150' } })
      leave()
      expect(hasUnsaved()).toBe(true)
    }
    const showHome = (answer: object | undefined) => {
      backend.queries['trainings:ofClient'] = answer
      return render(<ClientHome id={id} firstName="Marek" />)
    }
    afterEach(() => {
      cleanup()
      showHome(page({ current: null }))
    })

    it('once the training is skipped, but not when that fails', async () => {
      enter()
      render(<SkipTraining id={'t1' as Id<'trainings'>} step="1" />)
      await press(t('cycle.skip'))
      backend.mutate.mockRejectedValueOnce(new Error('offline'))
      await press(t('cycle.skip'))
      expect(hasUnsaved()).toBe(true)
      await press(t('cycle.skip'))
      expect(hasUnsaved()).toBe(false)
    })

    it('once the training is completed without it', async () => {
      const leave = showTraining({ kind: 'strength' })
      fireEvent.change(pulse(), { target: { value: '150' } })
      await press(t('workout.skip'))
      // A card back it is still there.
      await press(t('workout.previous'))
      expect(pulse()).toHaveValue(150)
      await press(t('workout.skip'))
      expect(hasUnsaved()).toBe(true)
      await press(t('workout.complete'))
      expect(hasUnsaved()).toBe(false)
      leave()
    })

    it.each([
      ['its step is over', page({ current: '2', shown: '2' })],
      ['the cycle is over', page({ current: null })],
      ['it was saved on another device', page({}, { endurance: { parts: PARTS, done: { planned: PARTS, seconds: 1200 }, last: null } })],
      ['the coach has taken the training out', page({ trainings: [] })],
    ])('once %s', (_, answer) => {
      enter()
      showHome(answer)
      expect(hasUnsaved()).toBe(false)
    })

    it('but not while the page is loading, another step is shown or a skipped one can still be done', () => {
      enter()
      const answers = [undefined, page(), page({ shown: '2', trainings: [] }), page({}, { decision: { isSkipped: true, date: today() } })]
      for (const answer of answers) {
        showHome(answer)
        cleanup()
        expect(hasUnsaved()).toBe(true)
      }
      showTraining({ decision: { isSkipped: true, date: today() } })
      expect(pulse()).toHaveValue(150)
    })
  })
})

it('keeps a report the server says is closed, as it may not be open yet', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-10T19:15') })
  const answers = { wellbeing: 'good', recovery: 'mostly', sleepDuration: 7, sleepQuality: 'deep', diet: 'fullDiet', water: 2, digestion: 'fine' }
  backend.queries['reports:mine'] = { report: { answers, digestionDetails: '', remark: 'A' }, last: null }
  backend.queries['coachings:coach'] = { name: 'Jan' }
  backend.mutate.mockRejectedValue(new ConvexError({ code: 'REPORT_CLOSED' }))
  const leave = show(<Report clientId={id} />)
  for (let card = 0; card < 3; card++) await press(t('report.next'))
  type(t('report.remark'), 'AB')
  await press(t('report.send'))
  expect(screen.getByLabelText(t('report.remark'))).toHaveValue('AB')
  expect(hasUnsaved()).toBe(true)
  type(t('report.remark'), 'ABC')
  leave()
  expect(hasUnsaved()).toBe(true)
  render(<Report clientId={id} />)
  expect(screen.getByLabelText(t('report.remark'))).toHaveValue('ABC')
  act(() => forgetDrafts())
})
