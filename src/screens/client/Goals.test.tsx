import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConvexError } from 'convex/values'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../../../convex/_generated/dataModel'
import { MAX_GOALS } from '../../../convex/model/goals'
import { setLanguage } from '../../i18n'
import { formatPastDay, today } from '../../lib/dates'
import { t } from '../../test/t'
import { ClientGoals, ClientGoalsNow, Goals, GoalsNow } from './Goals'

type Goal = { id: string; text: string; addedOn: string; at: number }
const backend = vi.hoisted(() => ({
  goals: undefined as unknown,
  reached: [] as { id: string; text: string; reachedOn: string }[],
  status: 'Exhausted',
  loadMore: vi.fn(),
  mutate: vi.fn(),
}))
vi.mock('convex/react', () => ({
  useQuery: () => backend.goals,
  usePaginatedQuery: () => ({ results: backend.reached, status: backend.status, loadMore: backend.loadMore }),
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))

const id = 'u2' as Id<'users'>
const goal = (id: string, at: number, addedOn = '2020-01-05'): Goal => ({ id, text: `Cel ${id}`, addedOn, at })
const have = (current: Goal[], hasReached = false) => {
  backend.goals = { id, name: 'Marek Lis', current, hasReached }
}
const button = (name: string) => screen.getByRole('button', { name })
const box = (text: string) => screen.getByRole('checkbox', { name: new RegExp(`^${text}`) })
/** Clicks a goal, each time elsewhere unless `y` says where, as rows close to each other in time and place are one double click. */
let y = 0
const click = (target: HTMLElement, at = (y += 60)) =>
  userEvent.pointer({ keys: '[MouseLeft]', target, coords: { clientX: 0, clientY: at } })
/** A change that is answered only when the test says so. */
const answerLater = () => {
  const { promise, resolve } = Promise.withResolvers<null>()
  backend.mutate.mockReturnValueOnce(promise)
  return () => act(async () => resolve(null))
}
const field = () => screen.getByLabelText(t('goals.text'))
const texts = () => screen.getAllByRole('checkbox').map(({ textContent }) => /^Cel \S/.exec(textContent!)![0])

beforeEach(() => {
  have([goal('3', 3), goal('2', 2), goal('1', 1)], true)
  backend.reached = [{ id: '0', text: 'Cel 0', reachedOn: '2020-01-10' }]
  backend.status = 'Exhausted'
  backend.loadMore.mockReset()
  backend.mutate.mockReset().mockResolvedValue(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(async () => await setLanguage('pl'))

describe('all goals, for the coach', () => {
  it('has the current ones with a pencil, their number and what ticking means, then the reached ones', async () => {
    render(<ClientGoals clientId={id} />)
    expect(screen.getByRole('heading', { level: 1, name: 'Cele' })).toBeInTheDocument()
    expect(screen.getByText('Marek Lis')).toBeInTheDocument()
    expect(texts()).toEqual(['Cel 3', 'Cel 2', 'Cel 1', 'Cel 0'])
    expect(box('Cel 3')).toHaveAccessibleName('Cel 3 od 5 stycznia 2020')
    expect(box('Cel 3')).toHaveAttribute('aria-checked', 'false')
    expect(box('Cel 0')).toHaveAccessibleName('Cel 0 10 stycznia 2020')
    expect(box('Cel 0')).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByText('3')).toBeInTheDocument()
    expect(screen.getByText(t('goals.hint'))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('goals.change', { name: 'Cel 0' }) })).not.toBeInTheDocument()

    act(() => void setLanguage('en'))
    expect(await screen.findByText('Tick a goal off when it is reached.')).toBeInTheDocument()
    expect(box('Cel 3')).toHaveAccessibleName('Cel 3 since January 5, 2020')
  })

  it('ticks off with today’s date, says so, and moves the focus to the next goal once it is gone', async () => {
    const { rerender } = render(<ClientGoals clientId={id} />)
    await click(box('Cel 2'))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('goals:reach', { id: '2', date: today() })
    expect(screen.getByText(t('goals.wasReached', { name: 'Cel 2' }))).toHaveAttribute('role', 'status')
    expect(box('Cel 2')).toHaveFocus()
    have([goal('3', 3), goal('1', 1)])
    rerender(<ClientGoals clientId={id} />)
    expect(box('Cel 1').closest('li')).toHaveFocus()

    // After the last one, the line in its place.
    await click(box('Cel 3'))
    have([])
    rerender(<ClientGoals clientId={id} />)
    expect(screen.getByText(t('goals.none')).parentElement).toHaveFocus()
    expect(screen.queryByText(t('goals.hint'))).not.toBeInTheDocument()
  })

  it('moves the focus from a goal that leaves though another one ticked before it couldn’t be saved', async () => {
    const { rerender } = render(<ClientGoals clientId={id} />)
    const first = Promise.withResolvers<null>()
    backend.mutate.mockReturnValueOnce(first.promise)
    await click(box('Cel 3'))
    await click(box('Cel 2'))
    await act(async () => first.reject(new Error('offline')))
    have([goal('3', 3), goal('1', 1)])
    rerender(<ClientGoals clientId={id} />)
    expect(box('Cel 1').closest('li')).toHaveFocus()
  })

  it('unticks a reached one, and says when there is no room for it', async () => {
    const { rerender } = render(<ClientGoals clientId={id} />)
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'TOO_MANY_GOALS' }))
    await click(box('Cel 0'))
    expect(screen.getByRole('alert')).toHaveTextContent(t('goals.tooMany', { number: MAX_GOALS }))
    await click(box('Cel 0'))
    expect(backend.mutate).toHaveBeenLastCalledWith('goals:unreach', { id: '0' })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText(t('goals.isCurrentAgain', { name: 'Cel 0' }))).toHaveAttribute('role', 'status')
    backend.reached = []
    rerender(<ClientGoals clientId={id} />)
    expect(screen.getByText(t('goals.noneReached')).parentElement).toHaveFocus()
  })

  it('says when ticking failed', async () => {
    backend.mutate.mockRejectedValue(new Error('offline'))
    render(<ClientGoals clientId={id} />)
    await click(box('Cel 2'))
    expect(screen.getByRole('alert')).toHaveTextContent(t('client.failed'))
    expect(screen.queryByText(t('goals.wasReached', { name: 'Cel 2' }))).not.toBeInTheDocument()
  })

  it('adds one, and keeps the text when it can’t be saved', async () => {
    render(<ClientGoals clientId={id} />)
    await userEvent.click(button(t('goals.add')))
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: t('goals.remove') })).not.toBeInTheDocument()
    await userEvent.type(field(), 'Bieg')
    for (const [error, text] of [
      [new Error('offline'), t('client.failed')],
      [new ConvexError({ code: 'TOO_MANY_GOALS' }), t('goals.tooMany', { number: MAX_GOALS })],
    ] as const) {
      backend.mutate.mockRejectedValueOnce(error)
      await userEvent.click(button(t('client.save')))
      expect(screen.getByRole('alert')).toHaveTextContent(text)
      expect(field()).toHaveValue('Bieg')
    }
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('goals:create', { clientId: id, text: 'Bieg', date: today() })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Dodano: Bieg')).toHaveAttribute('role', 'status')
  })

  it('changes one, whose form stays with the typing when the goal is ticked off elsewhere', async () => {
    const { rerender } = render(<ClientGoals clientId={id} />)
    await userEvent.click(button(t('goals.change', { name: 'Cel 2' })))
    await userEvent.type(field(), '!')
    have([goal('4', 4), goal('3', 3), goal('1', 1)])
    rerender(<ClientGoals clientId={id} />)
    expect(field()).toHaveValue('Cel 2!')
    expect(texts()).toEqual(['Cel 4', 'Cel 3', 'Cel 2', 'Cel 1', 'Cel 0'])
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('goals:update', { id: '2', text: 'Cel 2!' })
    expect(texts()).toEqual(['Cel 4', 'Cel 3', 'Cel 1', 'Cel 0'])
  })

  it('deletes one in its form after a second press, says so and moves the focus', async () => {
    const { rerender } = render(<ClientGoals clientId={id} />)
    await userEvent.click(button(t('goals.change', { name: 'Cel 2' })))
    await userEvent.click(button(t('goals.remove')))
    expect(backend.mutate).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(t('goals.removeWarning'))
    // The list without it may come before the answer.
    backend.mutate.mockImplementationOnce(async () => {
      have([goal('3', 3), goal('1', 1)])
      rerender(<ClientGoals clientId={id} />)
    })
    await userEvent.click(button(t('goals.remove')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('goals:remove', { id: '2' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(screen.getByText(t('goals.wasRemoved'))).toHaveAttribute('role', 'status')
    expect(box('Cel 1').closest('li')).toHaveFocus()
  })

  it('loads the older reached ones and moves the focus to the first of them, for both', async () => {
    const more = (id: string) => ({ id, text: `Cel ${id}`, reachedOn: '2020-01-10' })
    for (const show of [() => <ClientGoals clientId={id} />, () => <Goals clientId={id} />]) {
      backend.reached = [more('a')]
      backend.status = 'CanLoadMore'
      const { rerender, unmount } = render(show())
      await userEvent.click(button(t('comments.more')))
      expect(backend.loadMore).toHaveBeenLastCalledWith(10)
      backend.status = 'LoadingMore'
      rerender(show())
      backend.status = 'Exhausted'
      // One reached meanwhile comes to the top.
      backend.reached = [more('new'), more('a'), more('b'), more('c')]
      rerender(show())
      expect(screen.queryByRole('button', { name: t('comments.more') })).not.toBeInTheDocument()
      expect(screen.getByText('Cel b').closest('li')).toHaveFocus()
      unmount()
    }
  })

  it('says when the person is not their client', () => {
    backend.goals = null
    render(<ClientGoals clientId="x" />)
    expect(screen.getByText(t('client.notFound'))).toBeInTheDocument()
  })
})

describe('a failure', () => {
  const fail = (error: Error = new Error('offline')) => backend.mutate.mockRejectedValueOnce(error)

  it('goes when a goal is ticked off in the other block', async () => {
    render(<ClientGoals clientId={id} />)
    fail(new ConvexError({ code: 'TOO_MANY_GOALS' }))
    await click(box('Cel 0'))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    await click(box('Cel 2'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('goes when a goal is deleted or saved in its form, or a new one is added', async () => {
    render(<ClientGoals clientId={id} />)
    for (const presses of [
      [t('goals.change', { name: 'Cel 2' }), t('goals.remove'), t('goals.remove')],
      [t('goals.change', { name: 'Cel 2' }), t('client.save')],
      [t('goals.add'), t('client.save')],
    ]) {
      fail()
      await click(box('Cel 2'))
      expect(screen.getByRole('alert')).toHaveTextContent(t('client.failed'))
      for (const press of presses) {
        if (press === t('client.save')) await userEvent.type(field(), '!')
        await userEvent.click(button(press))
      }
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    }
  })

  it('stays when another goal ticked before it is known succeeds', async () => {
    render(<ClientGoals clientId={id} />)
    const first = Promise.withResolvers<null>()
    backend.mutate.mockReturnValueOnce(first.promise)
    await click(box('Cel 3'))
    const answer = answerLater()
    await click(box('Cel 2'))
    await act(async () => first.reject(new Error('offline')))
    await answer()
    expect(screen.getByRole('alert')).toHaveTextContent(t('client.failed'))
  })
})

describe('a form closed before its answer', () => {
  it('doesn’t close the form of another goal, or lose its text, whether it was saving or deleting', async () => {
    render(<ClientGoals clientId={id} />)
    for (const presses of [[t('client.save')], [t('goals.remove'), t('goals.remove')]]) {
      const answer = answerLater()
      await userEvent.click(button(t('goals.change', { name: 'Cel 3' })))
      for (const press of presses) await userEvent.click(button(press))
      await userEvent.click(button(t('client.cancel')))
      await userEvent.click(button(t('goals.change', { name: 'Cel 2' })))
      await userEvent.type(field(), '!')
      await answer()
      expect(field()).toHaveValue('Cel 2!')
      await userEvent.click(button(t('client.cancel')))
    }
  })

  it('doesn’t close the form of the next new goal', async () => {
    render(<ClientGoals clientId={id} />)
    const answer = answerLater()
    await userEvent.click(button(t('goals.add')))
    await userEvent.type(field(), 'Bieg')
    await userEvent.click(button(t('client.save')))
    await userEvent.click(button(t('client.cancel')))
    await userEvent.click(button(t('goals.add')))
    await userEvent.type(field(), 'Skok')
    await answer()
    expect(field()).toHaveValue('Skok')
  })
})

describe('a goal deleted elsewhere', () => {
  const gone = () => backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'GOAL_NOT_FOUND' }))

  it('is said to be gone when it is saved, and the text stays', async () => {
    render(<ClientGoals clientId={id} />)
    await userEvent.click(button(t('goals.change', { name: 'Cel 2' })))
    await userEvent.type(field(), '!')
    gone()
    await userEvent.click(button(t('client.save')))
    expect(screen.getByRole('alert')).toHaveTextContent('Ten cel został w międzyczasie usunięty.')
    expect(field()).toHaveValue('Cel 2!')
  })

  it('leaves the focus on the next one when its form is closed', async () => {
    const { rerender } = render(<ClientGoals clientId={id} />)
    await userEvent.click(button(t('goals.change', { name: 'Cel 2' })))
    have([goal('3', 3), goal('1', 1)])
    rerender(<ClientGoals clientId={id} />)
    await userEvent.click(button(t('client.cancel')))
    expect(box('Cel 1').closest('li')).toHaveFocus()
  })

  it('is said to be gone when it is ticked off or unticked', async () => {
    render(<ClientGoals clientId={id} />)
    for (const name of ['Cel 2', 'Cel 0']) {
      gone()
      await click(box(name))
      expect(screen.getByRole('alert')).toHaveTextContent(t('goals.gone'))
      // In the block of the goal.
      expect(screen.getByRole('alert').parentElement).toContainElement(box(name))
    }
  })
})

it('a double click ticks one goal, though the next one has moved under the pointer; two clicks apart tick two', async () => {
  const { rerender } = render(<ClientGoalsNow clientId={id} />)
  const ticked = () => backend.mutate.mock.calls.map(([, args]) => (args as { id: string }).id)
  await click(box('Cel 3'), 5000)
  have([goal('2', 2), goal('1', 1)])
  rerender(<ClientGoalsNow clientId={id} />)
  await click(box('Cel 2'), 5003)
  expect(ticked()).toEqual(['3'])
  await click(box('Cel 1'), 5080)
  expect(ticked()).toEqual(['3', '1'])
  // The keyboard has no such trouble.
  box('Cel 2').focus()
  await userEvent.keyboard(' ')
  expect(ticked()).toEqual(['3', '1', '2'])
})

describe('“Goals now” in About', () => {
  it('ticks off, adds and leads to all goals, without the pencils', async () => {
    render(<ClientGoalsNow clientId={id} />)
    expect(texts()).toEqual(['Cel 3', 'Cel 2', 'Cel 1'])
    expect(screen.getAllByRole('button').map((each) => each.getAttribute('aria-label') ?? each.textContent)).toEqual([
      t('goals.add'), t('goals.all'),
    ])
    await click(box('Cel 1'))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('goals:reach', { id: '1', date: today() })
    await userEvent.click(button(t('goals.add')))
    await userEvent.type(field(), 'Bieg{Enter}')
    expect(backend.mutate).toHaveBeenLastCalledWith('goals:create', { clientId: id, text: 'Bieg', date: today() })
    expect(screen.getByText('Dodano: Bieg')).toHaveAttribute('role', 'status')
    await userEvent.click(button(t('goals.all')))
    expect(window.location.pathname).toBe('/clients/u2/goals')
  })

  it('stays with a short line and the plus when there are none', () => {
    have([])
    render(<ClientGoalsNow clientId={id} />)
    expect(screen.getByText(t('goals.none'))).toBeInTheDocument()
    expect(button(t('goals.add'))).toBeInTheDocument()
  })
})

describe('for the client', () => {
  it('all goals have nothing to tick or change', () => {
    render(<Goals clientId={id} />)
    expect(screen.getByRole('heading', { level: 1, name: t('goals.yours') })).toBeInTheDocument()
    expect(screen.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
      'Cel 3 od 5 stycznia 2020', 'Cel 2 od 5 stycznia 2020', 'Cel 1 od 5 stycznia 2020', 'Cel 0 10 stycznia 2020',
    ])
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    expect(screen.getAllByRole('button').map(({ textContent }) => textContent)).toEqual([t('client.back')])
  })

  it('both blocks say when they have none', () => {
    have([])
    backend.reached = []
    render(<Goals clientId={id} />)
    expect(screen.getByText(t('goals.none'))).toBeInTheDocument()
    expect(screen.getByText(t('goals.noneReached'))).toBeInTheDocument()
  })

  it('the main screen has the current ones, a short line with only reached ones, and no card without any', async () => {
    const { rerender, container } = render(<GoalsNow clientId={id} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getAllByRole('button')).toHaveLength(1)
    await userEvent.click(button(t('goals.all')))
    expect(window.location.pathname).toBe('/goals')
    have([], true)
    rerender(<GoalsNow clientId={id} />)
    expect(screen.getByText(t('goals.none'))).toBeInTheDocument()
    expect(button(t('goals.all'))).toBeInTheDocument()
    have([])
    rerender(<GoalsNow clientId={id} />)
    expect(container).toBeEmptyDOMElement()
  })
})

it('a day has its year only once it is a year ago', () => {
  expect(formatPastDay('2026-12-01', '2027-01-11', 'pl')).toBe('1 grudnia')
  expect(formatPastDay('2026-01-12', '2027-01-11', 'en')).toBe('January 12')
  expect(formatPastDay('2026-01-11', '2027-01-11', 'en')).toBe('January 11, 2026')
})
