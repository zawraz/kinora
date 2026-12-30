import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { describe, expect, it, vi } from 'vitest'
import type { Id } from '../../convex/_generated/dataModel'
import { MAX_CARD_REMARKS } from '../../convex/model/comments'
import { MAX_CARD_RECORDINGS } from '../../convex/model/recordings'
import i18n, { currentLanguage } from '../i18n'
import { formatWeek } from '../lib/dates'
import { formatNumber } from '../lib/progress'
import { t } from '../test/t'
import { drag, layOut } from '../test/drag'
import { ClientCards } from './ClientCards'
import { ARMED_AFTER, ARMED_FOR, ARMED_TO_READ } from '../lib/armed'

const mutate = vi.hoisted(() => vi.fn(async () => null))
vi.mock('convex/react', () => ({ useMutation: () => mutate }))

const client = (id: string, name: string) => ({
  id,
  name,
  hasPlan: true,
  step: 1,
  steps: 4,
  isStepEmpty: false,
  isUnsaved: false,
  isPeriodized: false,
  mesocycle: null,
  completed: 0,
  skipped: 0,
  all: 8,
  completedThisWeek: 0,
  toReview: 0,
  remarks: { new: 0, current: 0, newest: null },
  recordings: { new: 0, newest: null },
  report: null,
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

  const press = (name: string) => act(async () => fireEvent.click(screen.getByRole('button', { name })))

  it('deletes nothing on a double press, and stays armed for a press half a second later', async () => {
    vi.useFakeTimers()
    try {
      open()
      await press(t('home.deleteClient'))
      for (const wait of [0, ARMED_AFTER - 1]) {
        act(() => vi.advanceTimersByTime(wait))
        await press(t('home.deleteArmed'))
        expect(mutate).not.toHaveBeenCalled()
        expect(screen.getByText(t('home.deleteHint'))).toBeInTheDocument()
      }
      act(() => vi.advanceTimersByTime(1))
      await press(t('home.deleteArmed'))
      expect(mutate).toHaveBeenCalledExactlyOnceWith({ clientId: 'u1' })
    } finally {
      vi.useRealTimers()
    }
  })

  it('doesn’t let the first press take longer by pressing again too soon', async () => {
    vi.useFakeTimers()
    try {
      open()
      await press(t('home.deleteClient'))
      act(() => vi.advanceTimersByTime(ARMED_AFTER - 1))
      await press(t('home.deleteArmed'))
      act(() => vi.advanceTimersByTime(ARMED_TO_READ - ARMED_AFTER + 1))
      expect(screen.getByRole('button', { name: t('home.deleteClient') })).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('takes a held Enter key for one press', () => {
    open()
    const button = screen.getByRole('button', { name: t('home.deleteClient') })
    // A browser clicks on each keydown that isn't prevented.
    expect(fireEvent.keyDown(button, { key: 'Enter' })).toBe(true)
    expect(fireEvent.keyDown(button, { key: 'Enter', repeat: true })).toBe(false)
    expect(fireEvent.keyDown(button, { key: 'Tab', repeat: true })).toBe(true)
  })

  it('has a bar that runs down for as long as the button is armed', async () => {
    vi.useFakeTimers()
    try {
      open()
      await press(t('home.deleteClient'))
      const armed = screen.getByRole('button', { name: t('home.deleteArmed') })
      const { animationDuration } = armed.querySelector<HTMLElement>('[aria-hidden]')!.style
      expect(animationDuration).toBe('15000ms')
      act(() => vi.advanceTimersByTime(parseInt(animationDuration) - 1))
      expect(armed).toHaveTextContent(t('home.deleteArmed'))
      act(() => vi.advanceTimersByTime(1))
      expect(armed).toHaveTextContent(t('home.deleteClient'))
    } finally {
      vi.useRealTimers()
    }
  })

  it('takes no typing while the name is being saved', async () => {
    open()
    const { promise, resolve } = Promise.withResolvers<null>()
    mutate.mockReturnValueOnce(promise)
    const field = screen.getByLabelText(t('home.clientName'))
    expect(field).not.toHaveAttribute('readonly')
    await press(t('client.save'))
    expect(field).toHaveAttribute('readonly')
    await act(async () => resolve(null))
  })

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
      act(() => vi.advanceTimersByTime(ARMED_TO_READ))
      // Too late: the button is back as it was, and this press only arms it again.
      fireEvent.click(screen.getByRole('button', { name: t('home.deleteClient') }))
      expect(mutate).not.toHaveBeenCalled()
      act(() => vi.advanceTimersByTime(ARMED_TO_READ - 500))
      await act(async () => fireEvent.click(screen.getByRole('button', { name: t('home.deleteArmed') })))
      expect(mutate).toHaveBeenCalledWith({ clientId: 'u1' })
    } finally {
      vi.useRealTimers()
    }
  })

  it('says what deleting does only while the button waits for the second press, and once for a screen reader', async () => {
    vi.useFakeTimers()
    vi.spyOn(console, 'error').mockImplementation(() => {})
    try {
      open()
      const hint = () => screen.queryByText(t('home.deleteHint'))
      expect(hint()).not.toBeInTheDocument()

      await press(t('home.deleteClient'))
      // Alone, in the one place that is read out, below the button's new label.
      expect(hint()!.parentElement).toHaveAttribute('aria-live', 'polite')
      expect(hint()!.parentElement).toHaveTextContent(`${t('home.deleteArmed')} ${t('home.deleteHint')}`)
      act(() => vi.advanceTimersByTime(ARMED_FOR))
      expect(hint()).toBeInTheDocument()
      act(() => vi.advanceTimersByTime(ARMED_TO_READ - ARMED_FOR))
      expect(hint()).not.toBeInTheDocument()
      expect(mutate).not.toHaveBeenCalled()

      await press(t('home.deleteClient'))
      act(() => vi.advanceTimersByTime(ARMED_AFTER))
      mutate.mockRejectedValueOnce(new Error('offline'))
      await press(t('home.deleteArmed'))
      expect(mutate).toHaveBeenCalledOnce()
      expect(hint()).not.toBeInTheDocument()
      expect(screen.getByRole('alert')).toHaveTextContent(t('client.failed'))
      await press(t('home.deleteClient'))
      expect(hint()).toBeInTheDocument()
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
  it('leads back to a plan that isn’t saved, before a review but after a new remark', () => {
    const name = () => screen.getAllByRole('button').at(-1)!.getAttribute('aria-label')
    const of = (action: string) => t('home.actionOf', { action, name: 'Marek' })
    showOne({ isUnsaved: true, toReview: 1 })
    expect(screen.getByText(t('home.unsaved'))).toBeInTheDocument()
    expect(name()).toBe(of(t('home.actions.unsaved')))
    fireEvent.click(screen.getByRole('button', { name: of(t('home.actions.unsaved')) }))
    expect(window.location.pathname).toBe('/clients/u1/plan')
    cleanup()
    showOne({ isUnsaved: true, remarks: { new: 1, current: 0, newest: 'Boli' } as Client['remarks'] })
    expect(name()).toBe(of(t('home.actions.remarks', { count: 1 })))
  })

  it.each([
    ['the cycle is completed', { step: null }, () => t('cycle.over')],
    ['the week is empty', { isStepEmpty: true }, () => t('cycle.round', { number: 1, all: 4 })],
    ['there is no plan', { hasPlan: false }, () => t('home.noPlan')],
  ])('stays white with only the part that needs attention yellow when %s', (_, changes, says) => {
    const card = showOne(changes)
    expect(card).toHaveClass('bg-card-a')
    expect(screen.getByText(says(), { selector: 'p, p span' }).closest('.bg-signal')).not.toBeNull()
  })

  it('has nothing yellow but the button for a review', () => {
    const card = showOne({ toReview: 1 })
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

describe('remarks on a client’s card', () => {
  const remarks = (fresh: number, current: number, newest: string | null = fresh ? 'My shoulder hurts.' : null) => ({
    remarks: { new: fresh, current, newest },
  })
  const badges = () => screen.queryAllByRole('button', { expanded: false }).map((badge) => badge.getAttribute('aria-label'))
  const newBadge = (number: number | string) => t('remarks.newCount', { number })
  const currentBadge = (number: number | string) => t('remarks.currentCount', { number })
  const action = (label: string) => screen.queryByRole('button', { name: t('home.actionOf', { action: label, name: 'Marek' }) })

  it('counts the current ones with the speech bubble: the notebook icon is only the notebook’s', () => {
    showOne(remarks(0, 2))
    const badge = screen.getByRole('button', { name: currentBadge(2) })
    expect(badge.querySelector('.lucide-message-circle')).not.toBeNull()
  })

  it('quotes the newest new one in a yellow box above a dark button, on a white card', () => {
    const card = showOne(remarks(1, 1))
    expect(card).toHaveClass('bg-card-a')
    const words = screen.getByText(t('report.quoted', { text: 'My shoulder hurts.' }))
    expect(words).toHaveClass('line-clamp-3')
    expect(isYellow('My shoulder hurts.')).toBe(true)
    // Cutting after three lines works only on an element without padding of its own.
    expect(words.className).not.toMatch(/(^| )p[xy]?-/)
    const button = action(t('home.actions.remarks', { count: 1 }))!
    expect(button).toHaveClass('bg-ink')
    expect(button).not.toHaveClass('bg-signal!')
    expect(words.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText(t('home.noReport')).compareDocumentPosition(words) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('puts the new ones before every other badge and the current ones after them, and takes the button', () => {
    showOne({ ...remarks(2, 5), hasPlan: false, toReview: 1 })
    expect(badges()).toEqual([newBadge(2), t('home.noPlan'), t('home.toReview', { number: 1 }), currentBadge(5)])
    // What else needs attention stays yellow.
    expect(screen.getByText(t('home.noPlan'), { selector: 'p' })).toHaveClass('bg-signal')
    expect(action(t('home.actions.remarks', { count: 2 }))).not.toBeNull()
    expect(action(t('home.actions.plan'))).toBeNull()
  })

  it('has new recordings after a review and before the current remarks, with a button that opens the newest', () => {
    const recordings = { new: 2, newest: { exerciseId: 'e1' as Id<'exercises'>, step: '3' } }
    const badge = t('home.newRecordings', { number: 2 })
    showOne({ ...remarks(0, 1), toReview: 1, recordings })
    expect(badges()).toEqual([t('home.toReview', { number: 1 }), badge, currentBadge(1)])
    expect(action(t('home.actions.recording'))).toBeNull()
    cleanup()

    showOne({ ...remarks(0, 1), recordings })
    expect(badges()).toEqual([badge, currentBadge(1)])
    const button = action(t('home.actions.recording'))!
    expect(button).toHaveClass('bg-signal!')
    fireEvent.click(button)
    expect(window.location.pathname).toBe('/clients/u1/plan/e1/3')
    cleanup()

    showOne({ ...remarks(0, 0), recordings: { new: MAX_CARD_RECORDINGS + 1, newest: { exerciseId: 'e1' as Id<'exercises'>, step: null } } })
    expect(badges()).toEqual([t('home.newRecordings', { number: `${MAX_CARD_RECORDINGS}+` })])
    fireEvent.click(action(t('home.actions.recording'))!)
    expect(window.location.pathname).toBe('/clients/u1/plan/e1')
  })

  it('opens the remarks page from its button', () => {
    showOne(remarks(1, 1))
    fireEvent.click(action(t('home.actions.remarks', { count: 1 }))!)
    expect(window.location.pathname).toBe('/clients/u1/remarks')
  })

  it('only counts those that are current but no longer new, in a white badge without words or a button', () => {
    const card = showOne(remarks(0, 3))
    expect(badges()).toEqual([currentBadge(3)])
    expect(screen.getByRole('button', { name: currentBadge(3) })).toHaveClass('bg-white')
    expect(card.querySelector('.bg-signal')).toBeNull()
    // Only the name, the settings and the badge: one card has no grip.
    expect(action(t('home.actions.remarks', { count: 1 }))).toBeNull()
    expect(within(card).getAllByRole('button')).toHaveLength(3)
  })

  it('says nothing of remarks without current ones', () => {
    const card = showOne()
    expect(badges()).toEqual([])
    expect(card.querySelector('.line-clamp-3')).toBeNull()
  })

  it('writes a number at the limit as it is', () => {
    showOne(remarks(MAX_CARD_REMARKS, MAX_CARD_REMARKS))
    expect(badges()).toEqual([newBadge(MAX_CARD_REMARKS), currentBadge(MAX_CARD_REMARKS)])
  })

  it('writes a number past the limit as the limit with a plus', () => {
    showOne(remarks(MAX_CARD_REMARKS + 1, MAX_CARD_REMARKS + 1))
    expect(badges()).toEqual([newBadge(`${MAX_CARD_REMARKS}+`), currentBadge(`${MAX_CARD_REMARKS}+`)])
  })

  it('tells a screen reader that the quotation is the newest new remark', () => {
    showOne(remarks(1, 1))
    const leadIn = screen.getByText(t('home.newestRemark'))
    expect(leadIn).toHaveClass('sr-only')
    expect(leadIn.parentElement).toContainElement(screen.getByText(t('report.quoted', { text: 'My shoulder hurts.' })))
  })

  it('has the words of its button in every form of both languages', async () => {
    const forms = (lng: 'pl' | 'en') => [1, 2, 5, 22].map((count) => i18n.t('home.actions.remarks', { count, lng }))
    expect(forms('en')).toEqual(['See the remark', 'See the remarks', 'See the remarks', 'See the remarks'])
    expect(forms('pl')).toEqual(['Zobacz uwagę', 'Zobacz uwagi', 'Zobacz uwagi', 'Zobacz uwagi'])
  })
})

describe('the weekly report on a client’s card', () => {
  const answers = {
    wellbeing: 'soSo',
    recovery: 'mostly',
    sleepDuration: 6.5,
    sleepQuality: 'wokeUp',
    diet: 'largeDeviations',
    water: 2,
    digestion: 'fine',
  }
  const report = (...shown: [string, 'worse' | 'better' | null][]) =>
    ({ weekStart: '2027-01-04', answers, shown: shown.map(([name, change]) => ({ name, change })) }) as Client['report']
  const place = (name: 'wellbeing' | 'sleepDuration' | 'diet') =>
    screen.getByText(t(`report.shortNames.${name}`)).closest('dl > div') as HTMLElement

  it('says which week it is from, with two answers by name, icon and value in the order given', () => {
    showOne({ report: report(['sleepDuration', null], ['diet', null]) })
    expect(screen.getByText(t('home.reportFor', { week: formatWeek('2027-01-04', currentLanguage()) }))).toBeInTheDocument()
    expect(screen.getAllByRole('term').map((term) => term.textContent)).toEqual([
      t('report.shortNames.sleepDuration'),
      t('report.shortNames.diet'),
    ])
    expect(screen.getAllByRole('definition').map((value) => value.textContent)).toEqual([
      `${formatNumber(6.5, currentLanguage())} ${t('report.units.sleepDuration')}`,
      t('report.choices.largeDeviations'),
    ])
    expect(place('diet').querySelector('svg[aria-hidden]')).not.toBeNull()
    expect(screen.queryByText(t('home.noReport'))).toBeNull()
  })

  it('marks a worse answer yellow with an arrow down, and a better one with an arrow up and no color', () => {
    showOne({ report: report(['wellbeing', 'worse'], ['diet', 'better']) })
    expect(place('wellbeing')).toHaveClass('bg-signal')
    expect(within(place('wellbeing')).getByText(t('report.worse'))).toHaveClass('sr-only')
    expect(place('wellbeing').querySelector('.lucide-arrow-down')).not.toBeNull()
    expect(place('diet')).not.toHaveClass('bg-signal')
    expect(within(place('diet')).getByText(t('report.better'))).toHaveClass('sr-only')
    expect(place('diet').querySelector('.lucide-arrow-up')).not.toBeNull()
  })

  it('has no arrow and no color without a change, and changes neither the badges nor the button', () => {
    showOne({ report: report(['wellbeing', 'worse'], ['diet', null]) })
    expect(place('diet').querySelector('.lucide-arrow-up, .lucide-arrow-down')).toBeNull()
    expect(place('diet')).not.toHaveClass('bg-signal')
    // Only the grip and the settings are beside the name.
    expect(screen.getAllByRole('button')).toHaveLength(2)
  })

  it('says there is none when there is no report, or only an old one', () => {
    showOne()
    expect(screen.getByText(t('home.noReport'))).toBeInTheDocument()
    expect(screen.queryByRole('term')).toBeNull()
  })
})
