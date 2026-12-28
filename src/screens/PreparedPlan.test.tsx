import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { ConvexError } from 'convex/values'
import { beforeEach, expect, it, vi } from 'vitest'
import { today } from '../lib/dates'
import { t } from '../test/t'
import { Plans } from './Plans'
import { PreparedPlan } from './PreparedPlan'

const backend = vi.hoisted(() => ({ queries: {} as Record<string, unknown>, asked: {} as Record<string, unknown>, mutate: vi.fn() }))
vi.mock('convex/react', () => ({
  useQuery: (query: FunctionReference<'query'>, args: unknown) => {
    backend.asked[getFunctionName(query)] = args
    return backend.queries[getFunctionName(query)]
  },
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) =>
    backend.mutate(getFunctionName(mutation), args),
}))

const EXERCISE = { id: 'e1', name: 'RDL', sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts: [], results: [], hasComments: false }
const TRAINING = { id: 't1', name: 'Góra', color: 'a', decision: null, hasComments: false, exercises: [EXERCISE] }
const open = (fields: object = {}) => {
  backend.queries['programs:prepared'] = {
    id: 'p1',
    state: 'draft',
    name: 'Siła',
    client: { id: 'u2', name: 'Marek' },
    isClientBusy: false,
    cycle: { kind: 'simple', repeats: 2 },
    steps: [{ key: '1', finishedOn: null, trainings: 1 }, { key: '2', finishedOn: null, trainings: 1 }],
    shown: '1',
    trainings: [TRAINING],
    ...fields,
  }
  return render(<PreparedPlan id="p1" />)
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })

beforeEach(() => {
  backend.queries = { 'coachings:clients': [{ id: 'u2', name: 'Marek' }] }
  backend.mutate.mockReset().mockResolvedValue('p9')
  vi.spyOn(console, 'error').mockImplementation(() => {})
  window.history.replaceState(null, '', '/plans/p1')
})

it('gives a draft to its client, now or after the plan they have', async () => {
  const { unmount } = open()
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Plan dla: Marek')
  await userEvent.click(button(t('plans.confirm')))
  expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('programs:confirm', { id: 'p1', start: 'now', today: today() })
  expect(window.location.pathname).toBe('/clients/u2/plan')
  unmount()
  open({ isClientBusy: true })
  await userEvent.click(button(t('plans.startAfter')))
  expect(backend.mutate).toHaveBeenLastCalledWith('programs:confirm', { id: 'p1', start: 'after', today: today() })
  expect(button(t('plans.startNow'))).toBeInTheDocument()
})

it('keeps the plan’s buttons together in the bar at the bottom of the screen', async () => {
  const { unmount } = open()
  const bar = () => within(screen.getByRole('region', { name: t('plans.actions') }))
  for (const name of [t('plans.confirm'), t('client.addTraining'), t('plans.remove.draft')]) {
    expect(bar().getByRole('button', { name })).toBeInTheDocument()
  }
  await userEvent.click(bar().getByRole('button', { name: t('plans.remove.draft') }))
  expect(bar().getByText(t('plans.removeWarning.draft'))).toBeInTheDocument()
  unmount()
  open({ state: 'template', client: null })
  expect(bar().getByRole('button', { name: t('plans.assign') })).toBeInTheDocument()
})

it('can’t confirm a plan without exercises, and changes them without results', async () => {
  const { unmount } = open({ trainings: [{ ...TRAINING, exercises: [] }] })
  expect(button(t('plans.confirm'))).toBeDisabled()
  unmount()
  open()
  await userEvent.click(button(/^RDL/))
  expect(screen.queryByRole('button', { name: t('client.addResult') })).not.toBeInTheDocument()
  await userEvent.click(button(t('client.save')))
  expect(backend.mutate).toHaveBeenLastCalledWith('exercises:update', expect.objectContaining({ id: 'e1' }))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('spreads the plan over mesocycles, each week with its own trainings', async () => {
  const { unmount } = open({ state: 'template', client: null })
  await userEvent.click(button(t('cycle.change')))
  await userEvent.click(button(t('cycle.kinds.periodized')))
  expect(screen.getByText('Liczba tygodni: 12')).toBeInTheDocument()
  // A longer first block with another lighter week, and one block less.
  const first = within(screen.getByRole('group', { name: 'Mezocykl 1' }))
  await userEvent.clear(first.getByLabelText(t('cycle.weekCount')))
  await userEvent.type(first.getByLabelText(t('cycle.weekCount')), '5')
  await userEvent.click(first.getByRole('button', { name: 'Tydzień 5' }))
  await userEvent.click(first.getByRole('button', { name: 'Tydzień 4' }))
  await userEvent.click(button(t('cycle.removeMesocycle', { number: 3 })))
  await userEvent.click(button(t('client.save')))
  const weeks = (keys: string[], lighter: string) => keys.map((key) => ({ key, isLighter: key === lighter }))
  expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('programs:setCycle', {
    plan: { programId: 'p1' },
    cycle: {
      kind: 'periodized',
      mesocycles: [
        { name: 'Hipertrofia', goal: 'duża objętość, umiarkowany ciężar', microcycles: weeks(['1', '2', '3', '4', '5'], '5') },
        { name: 'Siła', goal: 'średnia objętość, duży ciężar', microcycles: weeks(['6', '7', '8', '9'], '9') },
      ],
    },
  })
  unmount()

  const cycle = {
    kind: 'periodized',
    mesocycles: [{ name: 'Siła', goal: '', microcycles: [{ key: '1', isLighter: false }, { key: '7', isLighter: true }] }],
  }
  const steps = [{ key: '1', finishedOn: null, trainings: 1 }, { key: '7', finishedOn: null, trainings: 0 }]
  open({ state: 'template', client: null, cycle, steps, shown: '7', trainings: [] })
  expect(screen.getByText(t('cycle.lighterHint'))).toBeInTheDocument()
  expect(screen.getByText('Tygodnie bez treningów: 2')).toBeInTheDocument()
  await userEvent.click(button(t('cycle.copyPrevious')))
  expect(backend.mutate).toHaveBeenLastCalledWith('trainings:copyPrevious', { plan: { programId: 'p1' }, step: '7' })
  await userEvent.selectOptions(screen.getByLabelText(t('cycle.shownWeek')), '1')
  expect(backend.asked['programs:prepared']).toEqual({ id: 'p1', step: '1' })
})

it('gives a template to a client as a draft, unless one is already being prepared', async () => {
  open({ state: 'template', client: null })
  backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'DRAFT_EXISTS' }))
  await userEvent.click(button(t('plans.assign')))
  await userEvent.click(button('Marek'))
  expect(screen.getByRole('alert')).toHaveTextContent(t('plans.draftExists'))
  await userEvent.click(button('Marek'))
  expect(backend.mutate).toHaveBeenLastCalledWith('programs:prepare', { clientId: 'u2', from: { kind: 'plan', id: 'p1' } })
  expect(window.location.pathname).toBe('/plans/p9')
})

it('deletes a template only after asking', async () => {
  open({ state: 'template', client: null })
  await userEvent.click(button(t('plans.remove.template')))
  expect(backend.mutate).not.toHaveBeenCalled()
  await userEvent.click(button(t('plans.remove.template')))
  expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('programs:remove', { id: 'p1' })
  expect(window.location.pathname).toBe('/plans')
})

it('leaves whoever went elsewhere while it was being deleted where they are', async () => {
  let answer = () => {}
  backend.mutate.mockReturnValueOnce(new Promise<null>((resolve) => (answer = () => resolve(null))))
  const { unmount } = open({ state: 'template', client: null })
  await userEvent.click(button(t('plans.remove.template')))
  await userEvent.click(button(t('plans.remove.template')))
  unmount()
  window.history.replaceState(null, '', '/clients/u2/tests')
  await act(async () => answer())
  expect(window.location.pathname).toBe('/clients/u2/tests')
})

it('says when there is no such plan', () => {
  backend.queries['programs:prepared'] = null
  render(<PreparedPlan id="nope" />)
  expect(screen.getByText(t('plans.notFound'))).toBeInTheDocument()
})

it('lists the templates, and adds one', async () => {
  backend.queries['programs:templates'] = [
    { id: 'p1', name: 'Siła', cycle: { kind: 'simple', repeats: 4 }, trainings: ['Góra', 'Dół'] },
  ]
  render(<Plans />)
  expect(button(/^Siła/)).toHaveTextContent('Liczba rund: 4')
  await userEvent.click(button(t('plans.add')))
  await userEvent.type(screen.getByLabelText(t('plans.name')), 'Masa')
  await userEvent.click(button(t('client.save')))
  expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('programs:createTemplate', { name: 'Masa' })
  expect(window.location.pathname).toBe('/plans/p9')
})

it('can confirm a plan with only endurance in it, planned at an address of the plan', async () => {
  const run = { ...TRAINING, name: 'Bieg', exercises: [], kind: 'endurance', endurance: { parts: [{ role: 'main', level: 'easy', seconds: 1800 }], done: null, last: null } }
  const { unmount } = open({ trainings: [run] })
  expect(button(t('plans.confirm'))).toBeEnabled()
  await userEvent.click(button(t('client.changeTraining', { name: 'Bieg' })))
  expect(window.location.pathname).toBe('/plans/p1/endurance/t1')
  expect(screen.getByText('Marek')).toBeInTheDocument()
  unmount()
})
