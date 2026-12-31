import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../../convex/_generated/dataModel'
import { MAX_CARD_REMARKS } from '../../convex/model/comments'
import { MAX_CARD_RECORDINGS } from '../../convex/model/recordings'
import i18n, { currentLanguage } from '../i18n'
import { formatWeek } from '../lib/dates'
import { formatNumber } from '../lib/progress'
import { t } from '../test/t'
import { drag, layOut } from '../test/drag'
import { setPhone } from '../test/phone'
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
  toReview: 0,
  remarks: { new: 0, current: 0, newest: null },
  recordings: { new: 0, newest: null },
  report: null,
})

const show = (columns: number) => {
  const clients = [client('u1', 'Marek'), client('u2', 'Ola')] as unknown as ComponentProps<typeof ClientCards>['clients']
  render(<ClientCards clients={clients} last={null} />)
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
  const hint = () => screen.queryByText(`${t('home.deleteArmed')}. ${t('home.deleteHint')}`)

  it('deletes nothing on a double press, and stays armed for a press half a second later', async () => {
    vi.useFakeTimers()
    try {
      open()
      await press(t('home.deleteClient'))
      for (const wait of [0, ARMED_AFTER - 1]) {
        act(() => vi.advanceTimersByTime(wait))
        await press(t('home.deleteClient'))
        expect(mutate).not.toHaveBeenCalled()
        expect(hint()).toBeInTheDocument()
      }
      act(() => vi.advanceTimersByTime(1))
      await press(t('home.deleteClient'))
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
      await press(t('home.deleteClient'))
      act(() => vi.advanceTimersByTime(ARMED_TO_READ - ARMED_AFTER + 1))
      expect(hint()).not.toBeInTheDocument()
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
      const armed = screen.getByRole('button', { name: t('home.deleteClient') })
      const { animationDuration } = armed.querySelector<HTMLElement>('[style]')!.style
      expect(animationDuration).toBe('15000ms')
      act(() => vi.advanceTimersByTime(parseInt(animationDuration) - 1))
      expect(armed).toHaveTextContent('?')
      act(() => vi.advanceTimersByTime(1))
      expect(armed).not.toHaveTextContent('?')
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
      await act(async () => fireEvent.click(screen.getByRole('button', { name: t('home.deleteClient') })))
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
      expect(hint()).not.toBeInTheDocument()

      await press(t('home.deleteClient'))
      expect(hint()).toHaveAttribute('role', 'status')
      act(() => vi.advanceTimersByTime(ARMED_FOR))
      expect(hint()).toBeInTheDocument()
      act(() => vi.advanceTimersByTime(ARMED_TO_READ - ARMED_FOR))
      expect(hint()).not.toBeInTheDocument()
      expect(mutate).not.toHaveBeenCalled()

      await press(t('home.deleteClient'))
      act(() => vi.advanceTimersByTime(ARMED_AFTER))
      mutate.mockRejectedValueOnce(new Error('offline'))
      await press(t('home.deleteClient'))
      expect(mutate).toHaveBeenCalledOnce()
      expect(hint()).not.toBeInTheDocument()
      expect(screen.getByText(t('client.failed'))).toBeInTheDocument()
      await press(t('home.deleteClient'))
      expect(hint()).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })
})

type Client = ComponentProps<typeof ClientCards>['clients'][number]

/** One card, of a client with what `changes` says. */
const showOne = (changes: Partial<Client> = {}) => {
  const clients = [{ ...client('u1', 'Marek'), ...changes }] as unknown as Client[]
  render(<ClientCards clients={clients} last={null} />)
  return screen.getAllByRole('listitem')[0]!
}

/** Whether what shows `text` sits in a yellow box. */
const isYellow = (text: string) => screen.getByText(text, { exact: false }).closest('.bg-signal') !== null

describe('a client’s card', () => {
  it('leads back to a plan that isn’t saved, but only when nothing brings it to the top', () => {
    const name = () => screen.getAllByRole('button').at(-1)!.getAttribute('aria-label')
    const of = (action: string) => t('home.actionOf', { action, name: 'Marek' })
    showOne({ isUnsaved: true })
    expect(screen.getByText(t('home.unsaved'))).toBeInTheDocument()
    expect(name()).toBe(of(t('home.actions.unsaved')))
    fireEvent.click(screen.getByRole('button', { name: of(t('home.actions.unsaved')) }))
    expect(window.location.pathname).toBe('/clients/u1/plan')
    cleanup()
    showOne({ isUnsaved: true, toReview: 1 })
    expect(name()).toBe(of(t('home.actions.review')))
    cleanup()
    showOne({ isUnsaved: true, remarks: { new: 1, current: 0, newest: 'Boli' } as Client['remarks'] })
    expect(name()).toBe(of(t('home.actions.remarks', { count: 1 })))
  })

  it.each([
    ['the cycle is completed', { step: null }, () => t('cycle.over')],
    ['the week is empty', { isStepEmpty: true }, () => t('home.emptyWeek')],
    ['there is no plan', { hasPlan: false }, () => t('home.noPlan')],
  ])('stays white with only the part that needs attention yellow when %s', (_, changes, says) => {
    const card = showOne(changes)
    expect(card).toHaveClass('bg-card-a')
    expect(screen.getByText(says(), { selector: 'p, p span' }).closest('.bg-signal')).not.toBeNull()
  })

  it('has nothing yellow for a review, whose button is dark like any other', () => {
    const card = showOne({ toReview: 1 })
    expect(card).toHaveClass('bg-card-a')
    expect(card.querySelector('.bg-signal')).toBeNull()
    expect(screen.getByRole('button', { name: t('home.actionOf', { action: t('home.actions.review'), name: 'Marek' }) })).toHaveClass('bg-ink')
  })

  it('has its badges on a line of their own under the name, and no empty line without them', () => {
    showOne({ toReview: 1 })
    const badge = screen.getByRole('button', { name: t('home.toReview', { number: 1 }) })
    const line = badge.closest('ul')!
    expect(within(line).queryByRole('button', { name: t('home.move', { name: 'Marek' }) })).toBeNull()
    expect(within(line).queryByText('Marek')).toBeNull()
    expect(line.parentElement!.previousElementSibling).toContainElement(screen.getByRole('button', { name: 'Marek' }))
  })

  it('has no line for badges when there are none', () => {
    const card = showOne()
    expect(card.querySelector('ul')).toBeNull()
  })

  it('says how far the cycle is only to a screen reader, as the bar shows it', () => {
    const card = showOne({ completed: 5, skipped: 1 })
    const said = screen.getByText(new RegExp(t('home.doneInCycle', { done: 5, all: 8 })))
    expect(said).toHaveClass('sr-only')
    expect(said).toHaveTextContent(t('cycle.round', { number: 1, all: 4 }))
    expect(said).toHaveTextContent(t('home.skipped', { number: 1 }))
    expect(card.querySelector<HTMLElement>('.bg-action')!.style.width).toBe('62.5%')
    expect(card.querySelector<HTMLElement>('.bg-grid')!.style.width).toBe('12.5%')
  })

  it('shows no skipped trainings when there are none, and greys their part of the bar', () => {
    const card = showOne({ completed: 5 })
    expect(screen.queryByText(t('home.skipped', { number: 0 }))).toBeNull()
    expect(card.querySelector('.bg-grid')).not.toBeNull()
    expect(card.querySelector('.bg-map-1')).toBeNull()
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

  it('puts the new ones before every other badge and the current ones after them, while having nothing to train takes the button', () => {
    showOne({ ...remarks(2, 5), hasPlan: false, toReview: 1 })
    expect(badges()).toEqual([newBadge(2), t('home.noPlan'), t('home.toReview', { number: 1 }), currentBadge(5)])
    // What else needs attention stays yellow.
    expect(screen.getByText(t('home.noPlan'), { selector: 'p' })).toHaveClass('bg-signal')
    expect(action(t('home.actions.plan'))).not.toBeNull()
    expect(action(t('home.actions.remarks', { count: 2 }))).toBeNull()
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
    expect(button).toHaveClass('bg-ink')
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
    expect(forms('en')).toEqual(['See the message', 'See the messages', 'See the messages', 'See the messages'])
    expect(forms('pl')).toEqual(['Zobacz wiadomość', 'Zobacz wiadomości', 'Zobacz wiadomości', 'Zobacz wiadomości'])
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
  const report = (...shown: [string, 'worse' | 'better' | null, isProblem?: boolean][]) =>
    ({ weekStart: '2027-01-04', answers, shown: shown.map(([name, change, isProblem = change === 'worse']) => ({ name, change, isProblem })) }) as Client['report']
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

  it('marks an answer that stays the worst there is, without an arrow', () => {
    showOne({ report: report(['diet', null, true], ['wellbeing', null]) })
    expect(place('diet')).toHaveClass('bg-signal')
    expect(place('diet').querySelector('.lucide-arrow-up, .lucide-arrow-down')).toBeNull()
    expect(place('wellbeing')).not.toHaveClass('bg-signal')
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

describe('the order of the cards', () => {
  const NEW: Client['remarks'] = { new: 1, current: 1, newest: 'Boli' }
  const showAll = (...each: [string, Partial<Client>?][]) => {
    const clients = each.map(([name, changes], index) => ({ ...client(`u${index + 1}`, name), ...changes })) as unknown as Client[]
    return render(<ClientCards clients={clients} last={null} />)
  }
  const cards = () => screen.getAllByRole('listitem').filter((item) => item.dataset.id)
  const names = () => cards().map((card) => within(card).getAllByRole('button')[0]!.textContent)
  const ids = () => cards().map((card) => card.dataset.id)
  const grip = (name: string) => screen.getByRole('button', { name: t('home.move', { name }) })
  const line = () => document.querySelector('ul > li[aria-hidden]')

  it('has those with nothing to train first, then those to review, then those who wrote, above a line', () => {
    showAll(['Rest 1'], ['Wrote', { remarks: NEW }], ['Review', { toReview: 1 }], ['No plan', { hasPlan: false }], ['Rest 2'], ['Over', { step: null, toReview: 2, remarks: NEW }], ['Empty week', { isStepEmpty: true }])
    expect(names()).toEqual(['No plan', 'Over', 'Empty week', 'Review', 'Wrote', 'Rest 1', 'Rest 2'])
    expect(line()!.previousElementSibling).toHaveTextContent('Wrote')
  })

  it('has no line when everyone is on the same side of it', () => {
    showAll(['A'], ['B'])
    expect(line()).toBeNull()
    cleanup()
    showAll(['A', { toReview: 1 }], ['B', { hasPlan: false }])
    expect(line()).toBeNull()
  })

  it('slides a card to its new place when what it waits for changes, but not after a drag', () => {
    const animate = vi.fn()
    Object.assign(HTMLElement.prototype, { animate })
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('no-preference'), addEventListener: () => {}, removeEventListener: () => {} }))
    const top = vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockImplementation(function (this: HTMLElement) {
      return [...(this.parentElement?.children ?? [])].indexOf(this) * 100
    })
    try {
      const page = (toReview: number) => (
        <ClientCards clients={[client('u1', 'A'), { ...client('u2', 'B'), toReview }] as unknown as Client[]} last={null} />
      )
      const { rerender } = render(page(0))
      expect(animate).not.toHaveBeenCalled()
      rerender(page(1))
      expect(names()).toEqual(['B', 'A'])
      const from = animate.mock.calls.map(([frames]) => (frames as { transform: string }[])[0]!.transform)
      // The line is between them now.
      expect(from).toEqual(['translate(0px, 100px)', 'translate(0px, -200px)'])
    } finally {
      top.mockRestore()
      vi.unstubAllGlobals()
      delete (HTMLElement.prototype as { animate?: unknown }).animate
    }
  })

  it('takes a card only within its group, and leaves the places of the others', async () => {
    mutate.mockClear()
    showAll(['Rest 1'], ['Review', { toReview: 1 }], ['Rest 2'], ['Rest 3'])
    expect(names()).toEqual(['Review', 'Rest 1', 'Rest 2', 'Rest 3'])
    layOut(cards())
    // Over the card above the line, which doesn't take it.
    await (await drag(grip('Rest 1'), 0, -80))()
    expect(mutate).not.toHaveBeenCalled()

    layOut(cards())
    await (await drag(grip('Rest 1'), 0, 160))()
    expect(ids()).toEqual(['u2', 'u3', 'u4', 'u1'])
    // The one above the line stays second in the coach's own order.
    expect(mutate).toHaveBeenCalledExactlyOnceWith({ clientIds: ['u3', 'u2', 'u4', 'u1'] })
  })
})

describe('a client’s card on a phone', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })
  /** Each open card ends this far down; the window of jsdom is 768 tall. */
  const endAt = (bottom: number) => vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ bottom } as DOMRect)
  const problems = { weekStart: '2027-01-04', answers: { wellbeing: 'bad', recovery: 'mostly', diet: 'largeDeviations' }, shown: [{ name: 'wellbeing', change: 'worse', isProblem: true }, { name: 'recovery', change: null, isProblem: false }] } as unknown as Client['report']
  const toggle = () => screen.getByRole('button', { name: t('home.details', { name: 'Marek' }) })
  const action = () => screen.queryByRole('button', { name: t('home.actionOf', { action: t('home.actions.review'), name: 'Marek' }) })

  it('is folded to the name, the badges, the bar and the problems as icons, until it is opened', async () => {
    setPhone()
    endAt(900)
    showOne({ toReview: 1, completed: 5, report: problems })
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    expect(screen.getByRole('button', { name: t('home.toReview', { number: 1 }) })).toBeInTheDocument()
    const icons = within(screen.getByRole('list', { name: t('home.problems') })).getAllByRole('listitem')
    expect(icons.map(({ textContent }) => textContent)).toEqual([`${t('report.names.wellbeing')}: ${t('report.choices.bad')}`])
    expect(action()).toBeNull()

    fireEvent.click(toggle())
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
    expect(action()).toHaveClass('bg-ink')
    fireEvent.click(toggle())
    await waitFor(() => expect(action()).toBeNull())
  })

  it('has the grip also while it is folded', () => {
    setPhone()
    endAt(900)
    const { grip } = show(1)
    expect(grip).toBeInTheDocument()
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
  })

  it('starts open when all the cards fit, and can still be folded', async () => {
    setPhone()
    endAt(768)
    showOne({ toReview: 1 })
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
    expect(action()).toBeInTheDocument()
    fireEvent.click(toggle())
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    await waitFor(() => expect(action()).toBeNull())
  })

  it('leaves room for the navigation at the bottom', () => {
    setPhone()
    endAt(768)
    const clients = [client('u1', 'Marek')] as unknown as ComponentProps<typeof ClientCards>['clients']
    render(<div className="app-frame" style={{ paddingBottom: '64px' }}><ClientCards clients={clients} last={null} /></div>)
    expect(toggle()).toHaveAttribute('aria-expanded', 'false')
  })

  it('waits unseen for the font before it is measured', async () => {
    setPhone()
    const measured = endAt(700)
    let loaded = () => {}
    const fonts = { status: 'loading', ready: new Promise<void>((resolve) => (loaded = resolve)) }
    Object.defineProperty(document, 'fonts', { value: fonts, configurable: true })
    try {
      showOne({ toReview: 1 })
      expect(screen.getAllByRole('list', { hidden: true })[0]).toHaveClass('invisible')
      measured.mockReturnValue({ bottom: 900 } as DOMRect)
      await act(async () => loaded())
      expect(screen.getAllByRole('list')[0]).not.toHaveClass('invisible')
      expect(toggle()).toHaveAttribute('aria-expanded', 'false')
    } finally {
      Reflect.deleteProperty(document, 'fonts')
    }
  })

  it('stays open when the cards stop fitting while the coach is looking', () => {
    setPhone()
    endAt(700)
    const one = client('u1', 'Marek')
    const all = (...clients: unknown[]) => <ClientCards clients={clients as ComponentProps<typeof ClientCards>['clients']} last={null} />
    const { rerender } = render(all(one))
    endAt(900)
    rerender(all({ ...one, toReview: 1 }, client('u2', 'Ola')))
    expect(toggle()).toHaveAttribute('aria-expanded', 'true')
  })

  it('is whole and can’t be folded on a wider screen', () => {
    showOne({ toReview: 1 })
    expect(screen.queryByRole('button', { name: t('home.details', { name: 'Marek' }) })).toBeNull()
    expect(action()).toBeInTheDocument()
  })
})
