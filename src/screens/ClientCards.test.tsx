import { act, fireEvent, render, screen, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { t } from '../test/t'
import { drag, layOut } from '../test/drag'
import { ClientCards } from './ClientCards'
import { ARMED_FOR } from '../lib/armed'

const mutate = vi.hoisted(() => vi.fn(async () => null))
vi.mock('convex/react', () => ({ useMutation: () => mutate }))

const client = (id: string, name: string) => ({
  id,
  name,
  hasPlan: true,
  step: 1,
  steps: 4,
  isStepEmpty: false,
  isPeriodized: false,
  mesocycle: null,
  completed: 0,
  skipped: 0,
  all: 8,
  completedThisWeek: 0,
  toReview: 0,
  newComments: 0,
})

const show = (columns: number) => {
  const clients = [client('u1', 'Marek'), client('u2', 'Ola')] as unknown as ComponentProps<typeof ClientCards>['clients']
  render(<ClientCards clients={clients} span="week" last={null} />)
  const cards = screen.getAllByRole('listitem')
  layOut(cards, columns)
  return { card: cards[0]!, grip: screen.getByRole('button', { name: t('home.move', { name: 'Marek' }) }) }
}

describe('a client’s card held by its grip', () => {
  it('moves only up and down when the cards are one under another', async () => {
    const { card, grip } = show(1)
    const letGo = await drag(grip, 60, 30)
    expect(card.style.transform).toBe('translate3d(0px, 30px, 0)')
    await letGo()
  })

  it('moves sideways too when cards are next to each other', async () => {
    const { card, grip } = show(2)
    const letGo = await drag(grip, 60, 30)
    expect(card.style.transform).toBe('translate3d(60px, 30px, 0)')
    await letGo()
  })
})

describe('a client’s settings', () => {
  const open = () => {
    mutate.mockClear()
    show(1)
    fireEvent.click(screen.getByRole('button', { name: t('home.settings', { name: 'Marek' }) }))
  }

  it('renames the client', async () => {
    open()
    const field = screen.getByLabelText(t('home.clientName'))
    expect(field).toHaveValue('Marek')
    fireEvent.change(field, { target: { value: 'Marek (mornings)' } })
    await act(async () => fireEvent.click(screen.getByRole('button', { name: t('client.save') })))
    expect(mutate).toHaveBeenCalledWith({ clientId: 'u1', name: 'Marek (mornings)' })
  })

  it('deletes only on a second press within the time, and disarms after it', async () => {
    vi.useFakeTimers()
    try {
      open()
      fireEvent.click(screen.getByRole('button', { name: t('home.deleteClient') }))
      expect(mutate).not.toHaveBeenCalled()
      act(() => vi.advanceTimersByTime(ARMED_FOR))
      // Too late: the button is back as it was, and this press only arms it again.
      fireEvent.click(screen.getByRole('button', { name: t('home.deleteClient') }))
      expect(mutate).not.toHaveBeenCalled()
      act(() => vi.advanceTimersByTime(ARMED_FOR - 500))
      await act(async () => fireEvent.click(screen.getByRole('button', { name: t('home.deleteArmed') })))
      expect(mutate).toHaveBeenCalledWith({ clientId: 'u1' })
    } finally {
      vi.useRealTimers()
    }
  })
})

type Client = ComponentProps<typeof ClientCards>['clients'][number]

/** One card, of a client with what `changes` says. */
const showOne = (changes: Partial<Client> = {}, span: 'cycle' | 'week' = 'cycle') => {
  const clients = [{ ...client('u1', 'Marek'), ...changes }] as unknown as Client[]
  render(<ClientCards clients={clients} span={span} last={null} />)
  return screen.getAllByRole('listitem')[0]!
}

/** Whether what shows `text` sits in a yellow box. */
const isYellow = (text: string) => screen.getByText(text, { exact: false }).closest('.bg-signal') !== null

describe('a client’s card', () => {
  it.each([
    ['the cycle is completed', { step: null }, () => t('cycle.over')],
    ['the week is empty', { isStepEmpty: true }, () => t('cycle.round', { number: 1, all: 4 })],
    ['there is no plan', { hasPlan: false }, () => t('home.noPlan')],
  ])('stays white with only the part that needs attention yellow when %s', (_, changes, says) => {
    const card = showOne(changes)
    expect(card).toHaveClass('bg-card-a')
    expect(screen.getByText(says(), { selector: 'p, p span' }).closest('.bg-signal')).not.toBeNull()
  })

  it('has nothing yellow but the button for a review or comments', () => {
    const card = showOne({ toReview: 1, newComments: 2 })
    expect(card).toHaveClass('bg-card-a')
    expect(isYellow(t('cycle.round', { number: 1, all: 4 }))).toBe(false)
    expect(screen.getByRole('button', { name: t('home.actionOf', { action: t('home.actions.review'), name: 'Marek' }) })).toHaveClass('bg-signal!')
  })

  it('has its badges on a line of their own under the name, and no empty line without them', () => {
    showOne({ toReview: 1 })
    const badge = screen.getByRole('button', { name: t('home.toReview', { number: 1 }) })
    const line = badge.closest('ul')!
    expect(within(line).queryByRole('button', { name: t('home.move', { name: 'Marek' }) })).toBeNull()
    expect(within(line).queryByText('Marek')).toBeNull()
    expect(line.previousElementSibling).toContainElement(screen.getByRole('button', { name: 'Marek' }))
  })

  it('has no line for badges when there are none', () => {
    const card = showOne()
    expect(card.querySelector('ul')).toBeNull()
  })

  it('shows completed and skipped trainings as icons with numbers, and says the words', () => {
    showOne({ completed: 5, skipped: 1 })
    const done = screen.getByText(t('home.doneInCycle', { done: 5, all: 8 }))
    expect(done).toHaveClass('sr-only')
    expect(screen.getByText(t('home.doneOfAll', { done: 5, all: 8 }))).toHaveAttribute('aria-hidden')
    const skipped = screen.getByText(t('home.skipped', { number: 1 }))
    expect(skipped).toHaveClass('sr-only')
    expect(skipped.closest('p')).toBe(done.closest('p'))
    expect(done.closest('p')!.querySelectorAll('svg[aria-hidden]')).toHaveLength(2)
  })

  it('shows no skipped trainings when there are none, and greys their part of the bar', () => {
    const card = showOne({ completed: 5 })
    expect(screen.queryByText(t('home.skipped', { number: 0 }))).toBeNull()
    expect(card.querySelector('.bg-grid')).not.toBeNull()
    expect(card.querySelector('.bg-map-1')).toBeNull()
  })

  it('counts only the completed trainings of the week, without the bar and the skipped', () => {
    const card = showOne({ completedThisWeek: 3, skipped: 1 }, 'week')
    expect(screen.getByText(t('home.doneThisWeek', { number: 3 }))).toHaveClass('sr-only')
    expect(screen.getByText('3')).toHaveAttribute('aria-hidden')
    expect(screen.queryByText(t('home.skipped', { number: 1 }))).toBeNull()
    expect(card.querySelector('.bg-action')).toBeNull()
  })
})
