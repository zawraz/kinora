import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ClientPage } from '../../lib/progress'
import { drag, layOut } from '../../test/drag'
import { setPhone } from '../../test/phone'
import { t } from '../../test/t'
import { Plan } from './Plan'

const mutate = vi.hoisted(() => vi.fn())
vi.mock('convex/react', () => ({
  useQuery: () => undefined,
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => mutate(getFunctionName(mutation), args),
}))

const training = (id: string, name: string, more: object = {}) => ({
  id,
  name,
  color: 'a',
  hasComments: false,
  decision: null,
  exercises: [{ id: `${id}-e`, name: `Ćwiczenie ${id}`, sets: 3, measure: 'reps', target: '8', note: '', bodyParts: [], results: [], hasComments: false }],
  ...more,
})
const A = training('a', 'Trening A', { decision: { isSkipped: false, date: '2026-12-21' } })
const [B, C] = [training('b', 'Trening B'), training('c', 'Trening C')]
const page = (trainings: object[] = [A, B, C], more: object = {}) =>
  ({
    id: 'u2', name: 'Marek', viewer: 'coach', cycle: { kind: 'simple', repeats: 3 },
    steps: [{ key: '1', finishedOn: null, trainings: trainings.length }], current: '1', shown: '1',
    draft: null, next: null, unsaved: null, summary: null, trainings, week: { sets: 0, bodyParts: [] }, ...more,
  }) as unknown as ClientPage
const plan = (client = page()) => <Plan client={client} onShow={() => {}} />
const tabs = () => within(screen.getByRole('group', { name: t('client.trainings') }))
const tab = (name: string) => tabs().getByRole('button', { name })
const order = () => tabs().getAllByRole('button', { name: /^Trening/ }).map((each) => each.getAttribute('aria-label')!.at(-1)).join('')
const isHere = (name: string) => expect(tab(name)).toHaveAttribute('aria-current', 'true')
/** Moves the open tab one place to the right, by the keyboard. */
const moveRight = async (name: string) => {
  const boxes = tabs().getAllByRole('button', { name: /^Trening/ }).map((each) => each.parentElement!)
  layOut(boxes, boxes.length)
  tab(t('client.moveExercise', { name })).focus()
  for (const key of [' ', '{ArrowRight}', ' ']) await userEvent.keyboard(key)
}

beforeEach(() => {
  mutate.mockReset().mockResolvedValue(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe.each(['desktop', 'phone'])('the tabs of a plan’s trainings, on a %s', (size) => {
  beforeEach(() => void (size === 'phone' && setPhone()))

  it('open on the next training to do, and show another', async () => {
    render(plan())
    isHere('Trening B')
    await userEvent.click(tab('Trening C'))
    isHere('Trening C')
    // The others are there on a phone, but out of reach.
    const exercises = screen.getAllByRole('button', { name: /^Ćwiczenie/ }).filter((each) => !each.closest('[inert]'))
    expect(exercises.map((each) => each.textContent![10])).toEqual(['c'])
  })

  it('move by the open one’s grip at once, and stay on it', async () => {
    const { rerender } = render(plan())
    expect(tabs().getAllByRole('button', { name: /^Przesuń/ })).toHaveLength(1)
    await moveRight('Trening B')
    expect(mutate).toHaveBeenCalledExactlyOnceWith('trainings:move', { plan: { clientId: 'u2' }, step: '1', order: ['a', 'c', 'b'] })
    expect(order()).toBe('ACB')
    isHere('Trening B')
    rerender(plan(page([A, C, B])))
    expect(order()).toBe('ACB')
    isHere('Trening B')
  })

  it('go back when that fails, and say so', async () => {
    mutate.mockRejectedValue(new Error('offline'))
    render(plan())
    await moveRight('Trening B')
    expect(await screen.findByText(t('client.failed'))).toBeInTheDocument()
    expect(order()).toBe('ABC')
    isHere('Trening B')
  })

  it('open a training that was just added', async () => {
    const { promise, resolve } = Promise.withResolvers<string>()
    mutate.mockReturnValue(promise)
    const { rerender } = render(plan())
    await userEvent.click(tab(t('client.addTraining')))
    await userEvent.type(screen.getByLabelText(t('client.trainingName')), 'Trening D{Enter}')
    rerender(plan(page([A, B, C, training('d', 'Trening D', { mark: 'added' })])))
    isHere('Trening B')
    await act(async () => resolve('d'))
    await waitFor(() => isHere('Trening D'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('go on to another once the open one is gone', () => {
    const { rerender } = render(plan())
    rerender(plan(page([A, C])))
    isHere('Trening C')
  })

  it('can’t change a week that is over', () => {
    const cycle = { kind: 'periodized', mesocycles: [{ name: 'M', goal: '', microcycles: [{ key: '1', isLighter: false }, { key: '2', isLighter: false }] }] }
    const steps = [{ key: '1', finishedOn: '2026-12-21', trainings: 3 }, { key: '2', finishedOn: null, trainings: 0 }]
    render(plan(page(undefined, { cycle, steps, current: '2' })))
    expect(tabs().queryByRole('button', { name: /^Przesuń/ })).not.toBeInTheDocument()
    expect(tabs().queryByRole('button', { name: t('client.addTraining') })).not.toBeInTheDocument()
  })
})

it('moves a held tab only sideways', async () => {
  render(plan())
  const boxes = tabs().getAllByRole('button', { name: /^Trening/ }).map((each) => each.parentElement!)
  layOut(boxes, 3)
  const letGo = await drag(tab(t('client.moveExercise', { name: 'Trening B' })), 40, 60)
  expect(boxes[1]!.style.transform).toBe('translate3d(40px, 0px, 0)')
  await letGo()
})

it('ends with the week on a phone', async () => {
  setPhone()
  render(plan())
  await userEvent.click(tab(t('client.thisWeek')))
  isHere(t('client.thisWeek'))
})
