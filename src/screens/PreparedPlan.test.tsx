import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { ConvexError } from 'convex/values'
import { beforeEach, expect, it, vi } from 'vitest'
import { today } from '../lib/dates'
import { t } from '../test/t'
import { Plans } from './Plans'
import { PreparedPlan } from './PreparedPlan'

const backend = vi.hoisted(() => ({ queries: {} as Record<string, unknown>, mutate: vi.fn() }))
vi.mock('convex/react', () => ({
  useQuery: (query: FunctionReference<'query'>) => backend.queries[getFunctionName(query)],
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
    steps: [{ key: '1', finishedOn: null }, { key: '2', finishedOn: null }],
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
  expect(window.location.pathname).toBe('/clients/u2')
  unmount()
  open({ isClientBusy: true })
  await userEvent.click(button(t('plans.startAfter')))
  expect(backend.mutate).toHaveBeenLastCalledWith('programs:confirm', { id: 'p1', start: 'after', today: today() })
  expect(button(t('plans.startNow'))).toBeInTheDocument()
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
