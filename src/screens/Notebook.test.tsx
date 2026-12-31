import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConvexError } from 'convex/values'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addDays } from '../../convex/model/dates'
import { MAX_OPEN_ITEMS } from '../../convex/model/notebook'
import { setLanguage } from '../i18n'
import { ARMED_AFTER, ARMED_FOR } from '../lib/armed'
import { today } from '../lib/dates'
import { waitUntilArmed } from '../test/armed'
import { t } from '../test/t'
import { Notebook } from './Notebook'

const backend = vi.hoisted(() => ({ notebook: undefined as unknown, mutate: vi.fn() }))
vi.mock('convex/react', () => ({
  useQuery: () => backend.notebook,
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))

type Deadline = { at: number; hasHour: boolean }
const item = (id: string, isTicked = false, deadline: Deadline | null = null) => ({ id, text: `Rzecz ${id}`, isTicked, deadline, at: Number(id) })
const have = (items: ReturnType<typeof item>[], hasMoreTicked = false, newestTickedAt = 100) => {
  backend.notebook = { items, hasMoreTicked, newestTickedAt }
}
const button = (name: string) => screen.getByRole('button', { name })
const box = (id: string) => screen.getByRole('checkbox', { name: `Rzecz ${id}` })
const words = (id: string) => button(t('notebook.change', { name: `Rzecz ${id}` }))
const field = () => screen.getByLabelText(t('notebook.new'))
const said = (text: string) => expect(screen.getByText(text)).toHaveAttribute('role', 'status')
/** Clicks a box, each time elsewhere: rows close to each other in time and place are one double click. */
let y = 0
const click = (target: HTMLElement) =>
  userEvent.pointer({ keys: '[MouseLeft]', target, coords: { clientX: 0, clientY: (y += 60) } })
/** A change that is answered only when the test says so. */
const answerLater = () => {
  const { promise, resolve } = Promise.withResolvers<null>()
  backend.mutate.mockReturnValueOnce(promise)
  return () => act(async () => resolve(null))
}
const clearButton = () => screen.getByRole('button', { name: /^(Usuń odhaczone|Naciśnij ponownie)/ })
/** Both presses of "Clear N ticked", the second as soon as it counts. */
const clear = async () => {
  vi.useFakeTimers()
  await act(async () => fireEvent.click(clearButton()))
  act(() => vi.advanceTimersByTime(ARMED_AFTER))
  await act(async () => fireEvent.click(clearButton()))
  vi.useRealTimers()
}
const fail = () => backend.mutate.mockRejectedValueOnce(new Error('offline'))
const tooMany = () => backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'TOO_MANY_ITEMS' }))

beforeEach(() => {
  have([item('1'), item('2'), item('3', true), item('4', true)])
  backend.mutate.mockReset().mockResolvedValue(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(async () => {
  vi.useRealTimers()
  await setLanguage('pl')
})

describe('the notebook', () => {
  it('lists the items with a box and words for each, and says who sees them', async () => {
    render(<Notebook />)
    expect(screen.getByRole('heading', { level: 1, name: 'Notatki' })).toBeInTheDocument()
    expect(screen.getAllByRole('checkbox').map((each) => each.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true', 'true'])
    expect(screen.getByText('Rzecz 3')).toHaveClass('line-through')
    expect(screen.getByText('Rzecz 1')).not.toHaveClass('line-through')
    expect(screen.getByText('Te notatki widzisz tylko Ty.')).toBeInTheDocument()
    expect(button('Usuń odhaczone (2)')).toBeInTheDocument()

    act(() => void setLanguage('en'))
    expect(await screen.findByRole('heading', { name: 'Notes' })).toBeInTheDocument()
    expect(button('Clear 2 ticked')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('What to remember')).toBe(screen.getByLabelText('New note'))
  })

  it('shows no list or form until it is loaded', () => {
    backend.notebook = undefined
    render(<Notebook />)
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.queryByLabelText(t('notebook.new'))).not.toBeInTheDocument()
  })

  it('has only the form when there is nothing in it', () => {
    have([])
    render(<Notebook />)
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /odhaczone/ })).not.toBeInTheDocument()
    expect(field()).toBeInTheDocument()
  })

  it('ticks and unticks with the box, and the focus follows the item to its new place', async () => {
    const { rerender } = render(<Notebook />)
    await click(box('1'))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('notebook:setTicked', { id: '1', isTicked: true })
    have([item('2'), item('3', true), item('4', true), item('1', true)])
    rerender(<Notebook />)
    expect(box('1')).toHaveFocus()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    await userEvent.keyboard(' ')
    expect(backend.mutate).toHaveBeenLastCalledWith('notebook:setTicked', { id: '1', isTicked: false })
  })

  it('says why one can’t be unticked', async () => {
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'TOO_MANY_ITEMS' }))
    render(<Notebook />)
    await click(box('3'))
    expect(await screen.findByRole('alert')).toHaveTextContent(t('notebook.tooMany', { number: MAX_OPEN_ITEMS }))
  })

  it('adds with Enter, and empties the field only once saved, keeping the focus', async () => {
    render(<Notebook />)
    const answer = answerLater()
    await userEvent.type(field(), 'Kupić liny{Enter}')
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('notebook:create', { text: 'Kupić liny', deadline: null })
    expect(field()).toHaveValue('Kupić liny')
    // Once more while it is being saved adds nothing.
    await userEvent.keyboard('{Enter}')
    expect(backend.mutate).toHaveBeenCalledOnce()
    await answer()
    expect(field()).toHaveValue('')
    expect(field()).toHaveFocus()
    said(t('notebook.added', { name: 'Kupić liny' }))
  })

  it('adds with the plus, but nothing empty', async () => {
    render(<Notebook />)
    await userEvent.click(button('Dodaj'))
    await userEvent.type(field(), '   ')
    await userEvent.click(button('Dodaj'))
    expect(backend.mutate).not.toHaveBeenCalled()
    await userEvent.clear(field())
    await userEvent.type(field(), 'A')
    await userEvent.click(button('Dodaj'))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('notebook:create', { text: 'A', deadline: null })
    await waitFor(() => expect(field()).toHaveFocus())
  })

  it('keeps the text when it wasn’t saved, and says so', async () => {
    backend.mutate.mockRejectedValueOnce(new Error('offline'))
    render(<Notebook />)
    await userEvent.type(field(), 'A{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent(t('client.failed'))
    expect(field()).toHaveValue('A')

    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'TOO_MANY_ITEMS' }))
    await userEvent.type(field(), '{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent(t('notebook.tooMany', { number: MAX_OPEN_ITEMS }))
    expect(field()).toHaveValue('A')
  })

  it('changes an item in a form opened by its words', async () => {
    render(<Notebook />)
    await userEvent.click(words('1'))
    expect(backend.mutate).not.toHaveBeenCalled()
    const sheet = screen.getByRole('dialog', { name: t('notebook.changeTitle') })
    const input = within(sheet).getByLabelText(t('notebook.text'))
    expect(input).toHaveValue('Rzecz 1')
    await userEvent.clear(input)
    await userEvent.type(input, 'Nowa{Enter}')
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('notebook:update', { id: '1', text: 'Nowa', deadline: null })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps what is typed when the item is deleted elsewhere, and says it is gone', async () => {
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'ITEM_NOT_FOUND' }))
    const { rerender } = render(<Notebook />)
    await userEvent.click(words('1'))
    have([item('2')])
    rerender(<Notebook />)
    fireEvent.submit(screen.getByLabelText(t('notebook.text')).closest('form')!)
    expect(await screen.findByRole('alert')).toHaveTextContent(t('notebook.gone'))
  })

  it('deletes an item only after a second press, and moves the focus to the next one', async () => {
    const { rerender } = render(<Notebook />)
    await userEvent.click(words('1'))
    await userEvent.click(button(t('notebook.remove')))
    expect(screen.getByText(t('notebook.removeWarning'))).toBeInTheDocument()
    expect(backend.mutate).not.toHaveBeenCalled()
    waitUntilArmed()
    await userEvent.click(button(t('notebook.remove')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('notebook:remove', { id: '1' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    have([item('2'), item('3', true), item('4', true)])
    rerender(<Notebook />)
    expect(box('2').closest('li')).toHaveFocus()
    said(t('notebook.wasRemoved'))
  })

  it('keeps the focus in its place after the only item is deleted', async () => {
    have([item('1')])
    const { rerender } = render(<Notebook />)
    const place = screen.getByRole('list').parentElement!
    await userEvent.click(words('1'))
    await userEvent.click(button(t('notebook.remove')))
    waitUntilArmed()
    await userEvent.click(button(t('notebook.remove')))
    have([])
    rerender(<Notebook />)
    expect(place).toHaveFocus()
    // jsdom focuses what isn't shown too, which a browser doesn't.
    expect(place.className).not.toContain('hidden')
  })

  it('clears the ticked ones together after a second press in time', async () => {
    vi.useFakeTimers()
    const { rerender } = render(<Notebook />)
    const clear = () => button('Usuń odhaczone (2)')
    fireEvent.click(clear())
    expect(backend.mutate).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(ARMED_FOR))
    // Too late: this only arms it again.
    fireEvent.click(clear())
    expect(backend.mutate).not.toHaveBeenCalled()
    // Too soon, as with a double press.
    await act(async () => fireEvent.click(button(t('notebook.clearArmed'))))
    expect(backend.mutate).not.toHaveBeenCalled()
    act(() => vi.advanceTimersByTime(ARMED_AFTER))
    const answer = answerLater()
    await act(async () => fireEvent.click(button(t('notebook.clearArmed'))))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('notebook:clearTicked', { upTo: 100 })
    document.body.focus()
    have([item('1'), item('2')])
    rerender(<Notebook />)
    // Convex answers only after the list.
    await answer()
    expect(box('2').closest('li')).toHaveFocus()
    said(t('notebook.wasCleared'))
  })

  it('has a bar that runs down for as long as the clear button is armed, and takes a held Enter key for one press', () => {
    vi.useFakeTimers()
    render(<Notebook />)
    fireEvent.click(clearButton())
    const { animationDuration } = clearButton().querySelector<HTMLElement>('[aria-hidden]')!.style
    expect(animationDuration).toBe('3000ms')
    act(() => vi.advanceTimersByTime(parseInt(animationDuration) - 1))
    expect(clearButton()).toHaveTextContent(t('notebook.clearArmed'))
    act(() => vi.advanceTimersByTime(1))
    expect(clearButton()).toHaveTextContent('Usuń odhaczone (2)')
    expect(fireEvent.keyDown(clearButton(), { key: 'Enter', repeat: true })).toBe(false)
  })

  it('clears only what was ticked when the button was armed', async () => {
    vi.useFakeTimers()
    const { rerender } = render(<Notebook />)
    fireEvent.click(clearButton())
    act(() => vi.advanceTimersByTime(ARMED_AFTER))
    have([item('1'), item('3', true), item('4', true), item('2', true)], false, 200)
    rerender(<Notebook />)
    await act(async () => fireEvent.click(clearButton()))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('notebook:clearTicked', { upTo: 100 })
  })

  it('takes a failure away when something else is done', async () => {
    render(<Notebook />)
    fail()
    await clear()
    expect(screen.getByRole('alert')).toHaveTextContent(t('client.failed'))
    await click(box('1'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    tooMany()
    await userEvent.type(field(), 'A{Enter}')
    expect(screen.getByRole('alert')).toBeInTheDocument()
    await click(box('2'))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    tooMany()
    await click(box('3'))
    expect(screen.getByRole('alert')).toBeInTheDocument()
    await userEvent.click(words('1'))
    await userEvent.click(button(t('notebook.remove')))
    // The sheet's warning is an alert too.
    waitUntilArmed()
    await userEvent.click(button(t('notebook.remove')))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    fail()
    await click(box('1'))
    await userEvent.type(field(), '{Enter}')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('keeps a failure when something else begun before it was known succeeds', async () => {
    render(<Notebook />)
    const first = Promise.withResolvers<null>()
    backend.mutate.mockReturnValueOnce(first.promise)
    await click(box('1'))
    const answer = answerLater()
    await click(box('2'))
    await act(async () => first.reject(new Error('offline')))
    await answer()
    expect(screen.getByRole('alert')).toHaveTextContent(t('client.failed'))
  })

  it('stops watching an item that stays after clearing, so the focus isn’t moved later', async () => {
    const { rerender } = render(<Notebook />)
    const answer = answerLater()
    await clear()
    // Unticked elsewhere meanwhile, so it stays.
    have([item('1'), item('2'), item('3')])
    rerender(<Notebook />)
    await answer()
    ;(document.activeElement as HTMLElement).blur()
    have([item('1'), item('2')])
    rerender(<Notebook />)
    expect(document.body).toHaveFocus()
  })

  it('keeps the focus on the clear button while clearing and after it fails, and ignores more presses', async () => {
    const { promise, reject } = Promise.withResolvers<null>()
    backend.mutate.mockReturnValueOnce(promise)
    render(<Notebook />)
    clearButton().focus()
    await clear()
    expect(clearButton()).not.toBeDisabled()
    expect(clearButton()).toHaveAttribute('aria-disabled', 'true')
    await clear()
    expect(backend.mutate).toHaveBeenCalledOnce()
    await act(async () => reject(new Error('offline')))
    expect(clearButton()).toHaveFocus()
    expect(clearButton()).toHaveAttribute('aria-disabled', 'false')
  })

  it('adds one with a deadline, at noon without an hour', async () => {
    render(<Notebook />)
    await userEvent.type(field(), 'A')
    await userEvent.click(button(t('notebook.addDeadline')))
    const day = screen.getByLabelText(t('notebook.day'))
    expect(day).toHaveFocus()
    const next = addDays(today(), 3)
    fireEvent.change(day, { target: { value: next } })
    await userEvent.click(button('Dodaj'))
    expect(backend.mutate).toHaveBeenLastCalledWith('notebook:create', { text: 'A', deadline: { at: new Date(`${next}T12:00`).getTime(), hasHour: false } })
    // The next one starts without a deadline.
    expect(screen.getByLabelText(t('notebook.day')).closest('[inert]')).not.toBeNull()
    await userEvent.type(field(), 'B{Enter}')
    expect(backend.mutate).toHaveBeenLastCalledWith('notebook:create', { text: 'B', deadline: null })
  })

  it('doesn’t add one with a new deadline in the past', async () => {
    render(<Notebook />)
    await userEvent.type(field(), 'A')
    await userEvent.click(button(t('notebook.addDeadline')))
    fireEvent.change(screen.getByLabelText(t('notebook.day')), { target: { value: addDays(today(), -1) } })
    await userEvent.click(button('Dodaj'))
    expect(backend.mutate).not.toHaveBeenCalled()
  })

  it('changes a deadline, also one that has passed, and takes it away', async () => {
    const past = addDays(today(), -2)
    const at = (day: string, hour: string) => new Date(`${day}T${hour}`).getTime()
    have([item('1', false, { at: at(past, '17:30'), hasHour: true })])
    render(<Notebook />)
    const open = async () => {
      await userEvent.click(words('1'))
      return within(screen.getByRole('dialog'))
    }
    let sheet = await open()
    expect(sheet.getByLabelText(t('notebook.day'))).toHaveValue(past)
    fireEvent.change(sheet.getByLabelText(t('notebook.hour')), { target: { value: '18:15' } })
    await userEvent.click(sheet.getByRole('button', { name: t('client.save') }))
    expect(backend.mutate).toHaveBeenLastCalledWith('notebook:update', { id: '1', text: 'Rzecz 1', deadline: { at: at(past, '18:15'), hasHour: true } })
    sheet = await open()
    await userEvent.click(sheet.getByRole('button', { name: t('notebook.removeDeadline') }))
    expect(sheet.getByRole('button', { name: t('notebook.addDeadline') })).toHaveFocus()
    await userEvent.click(sheet.getByRole('button', { name: t('client.save') }))
    expect(backend.mutate).toHaveBeenLastCalledWith('notebook:update', { id: '1', text: 'Rzecz 1', deadline: null })
  })

  it('shows when each is due, and only one that is due stands out, unless it is ticked', () => {
    const at = (days: number) => new Date(`${addDays(today(), days)}T12:00`).getTime()
    have([item('1', false, { at: at(-1), hasHour: false }), item('2', false, { at: at(1), hasHour: true }), item('3', true, { at: at(-1), hasHour: false })])
    render(<Notebook />)
    expect(screen.getByText('Termin minął: wczoraj')).toHaveClass('bg-signal')
    expect(screen.getByText('Termin: jutro, 12:00')).not.toHaveClass('bg-signal')
    expect(screen.getByText('Termin: wczoraj')).not.toHaveClass('bg-signal')
  })

  it('writes a plus when there are more ticked ones than it shows', () => {
    have([item('3', true)], true)
    render(<Notebook />)
    expect(button('Usuń odhaczone (1+)')).toBeInTheDocument()
  })
})
