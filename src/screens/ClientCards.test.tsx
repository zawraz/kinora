import { act, fireEvent, render, screen } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { t } from '../test/t'
import { drag, layOut } from '../test/drag'
import { ClientCards } from './ClientCards'
import { ARMED_FOR } from './ClientSettings'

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
