import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { ConvexError } from 'convex/values'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addDays } from '../../../convex/model/dates'
import type { Id } from '../../../convex/_generated/dataModel'
import { setLanguage } from '../../i18n'
import { formatPastDay, today } from '../../lib/dates'
import { setPhone } from '../../test/phone'
import { waitUntilArmed } from '../../test/armed'
import { t } from '../../test/t'
import { ClientMeasurements, Measurements } from './Measurements'
import { HEADER } from '../../test/header'

type Entry = { id: string; date: string; kg: number; at: number; addedBy: { isMe: boolean; name: string | null; isAuthorGone?: boolean } | null }
const backend = vi.hoisted(() => ({
  about: undefined as unknown,
  /** The newest first, as the list is. */
  entries: [] as Entry[],
  /** One the list has not come to. */
  unlisted: null as Entry | null,
  isAll: true,
  /** Whether the open entry is still on its way. */
  isLoading: false,
  status: 'Exhausted',
  loadMore: vi.fn(),
  mutate: vi.fn(),
}))
vi.mock('convex/react', async (original) => ({
  ...(await original<object>()),
  useQuery: (query: FunctionReference<'query'>, args: { id: string; date: string; from: string | null } | 'skip') => {
    if (args === 'skip') return undefined
    const name = getFunctionName(query)
    if (name in HEADER) return HEADER[name]
    if (name === 'weights:about') return backend.about
    if (name === 'sizes:last') return null
    if (name === 'sizes:graph') return NO_SIZES
    if (name === 'weights:last') return backend.entries[0]?.kg ?? null
    if (name === 'weights:onDay') return backend.entries.find(({ date }) => date === args.date) ?? null
    if (name === 'weights:byId') {
      if (backend.isLoading) return undefined
      return backend.unlisted ?? backend.entries.find(({ id }) => id === args.id) ?? null
    }
    const points = backend.entries.filter(({ date }) => args.from === null || date >= args.from).map(({ date, kg }) => ({ day: date, kg })).reverse()
    // One answer for the same question, as from the real one.
    return JSON.stringify(points) === JSON.stringify(graph.points) && graph.isAll === backend.isAll
      ? graph
      : (graph = { points, isAll: backend.isAll })
  },
  usePaginatedQuery: (query: FunctionReference<'query'>) => ({ results: getFunctionName(query) === 'weights:entries' ? backend.entries : [], status: backend.status, loadMore: backend.loadMore }),
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))
const NO_SIZES = { points: [], isAll: true }
let graph: { points: { day: string; kg: number }[]; isAll: boolean } = { points: [], isAll: true }

const id = 'u2' as Id<'users'>
const now = today()
const ago = (days: number) => addDays(now, -days)
const dayText = (day: string) => formatPastDay(day, now, 'pl')
const entry = (id: string, date: string, kg: number, addedBy: Entry['addedBy'] = null): Entry => ({ id, date, kg, at: 0, addedBy })
const button = (name: string) => screen.getByRole('button', { name })
const field = () => screen.getByLabelText<HTMLInputElement>(t('weights.weight'))
const date = () => screen.getByLabelText<HTMLInputElement>(t('measurements.date'))
const rows = () => within(screen.getByRole('list')).getAllByRole('button')
const chart = () => screen.getByRole('img', { name: /^Waga/ })
const sheet = () => within(screen.getByRole('dialog'))
const headings = () => screen.getAllByRole('heading', { level: 2 }).map(({ textContent }) => textContent)
const saveSheet = () => userEvent.click(sheet().getByRole('button', { name: t('client.save') }))
const asClient = () => <Measurements clientId={id} />
const asCoach = () => <ClientMeasurements clientId={id} />

beforeEach(() => {
  backend.about = { id, name: 'Marek Lis', firstName: 'Marek' }
  backend.entries = [
    entry('4', ago(1), 82.4),
    entry('3', ago(2), 82.2, { isMe: false, name: 'Jan Nowak' }),
    entry('2', ago(5), 82.5),
    entry('1', ago(40), 84),
  ]
  backend.isAll = true
  backend.isLoading = false
  backend.unlisted = null
  backend.status = 'Exhausted'
  graph = { points: [], isAll: true }
  backend.loadMore.mockReset()
  backend.mutate.mockReset().mockResolvedValue(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(async () => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  await setLanguage('pl')
})

describe('the form', () => {
  it('starts today at the last weight, and saves it', async () => {
    const { rerender } = render(asClient())
    expect(date()).toHaveValue(now)
    expect(field()).toHaveValue(82.4)
    screen.getByRole('slider').focus()
    await userEvent.keyboard('{ArrowLeft}{ArrowLeft}{ArrowLeft}')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('weights:save', { clientId: id, date: now, kg: 82.1, seen: null })
    const older = backend.entries
    backend.entries = [entry('5', now, 82.1), ...older]
    rerender(asClient())
    expect(screen.getByText(`Zapisano: 82,1 kg, ${dayText(now)}.`)).toBeInTheDocument()
    expect(screen.queryByText(/ma już wpis/)).not.toBeInTheDocument()
    expect(field()).toHaveValue(82.1)
    // Not once it is deleted again, nor with anything new.
    backend.entries = older
    rerender(asClient())
    expect(screen.queryByText(/^Zapisano/)).not.toBeInTheDocument()
    backend.entries = [entry('5', now, 82.1), ...older]
    rerender(asClient())
    fireEvent.change(field(), { target: { value: '81.9' } })
    expect(screen.queryByText(/^Zapisano/)).not.toBeInTheDocument()
    expect(screen.getByText(t('weights.replaces', { weight: '82,1 kg' }))).toBeInTheDocument()
  })

  it('is empty before the first entry, and saves nothing until a weight is set', async () => {
    backend.entries = []
    render(asClient())
    expect(field()).toHaveValue(null)
    await userEvent.click(button(t('client.save')))
    fireEvent.submit(field().form!)
    expect(backend.mutate).not.toHaveBeenCalled()
    expect(headings()).toContain(t('measurements.none'))
    fireEvent.change(field(), { target: { value: '70.5' } })
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenCalledWith('weights:save', expect.objectContaining({ kg: 70.5 }))
  })

  it('says before saving that the day has an entry, which it then replaces', async () => {
    render(asClient())
    const note = t('weights.replaces', { weight: '82,2 kg' })
    expect(screen.queryByText(note)).not.toBeInTheDocument()
    fireEvent.change(date(), { target: { value: ago(2) } })
    expect(screen.getByText(note)).toBeInTheDocument()
    expect(date()).toHaveAccessibleDescription(note)
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenCalledWith('weights:save', { clientId: id, date: ago(2), kg: 82.4, seen: { id: '3', kg: 82.2 } })
  })

  it('follows the last weight only until it is touched', () => {
    const { rerender } = render(asClient())
    backend.entries = [entry('5', now, 81), ...backend.entries]
    rerender(asClient())
    expect(field()).toHaveValue(81)
    fireEvent.change(field(), { target: { value: '80' } })
    backend.entries = backend.entries.slice(1)
    rerender(asClient())
    expect(field()).toHaveValue(80)
    // Also when it is emptied to type another number.
    fireEvent.change(field(), { target: { value: '' } })
    rerender(asClient())
    expect(field()).toHaveValue(null)
  })

  it('keeps the focus when the last weight changes under it, untouched', () => {
    const { rerender } = render(asClient())
    screen.getByRole('slider').focus()
    backend.entries = [entry('5', now, 81), ...backend.entries]
    rerender(asClient())
    expect(field()).toHaveValue(81)
    expect(screen.getByRole('slider')).toHaveFocus()
  })

  it('keeps a half-typed first weight when an entry comes', () => {
    backend.entries = []
    const { rerender } = render(asClient())
    fireEvent.change(field(), { target: { value: '8' } })
    backend.entries = [entry('5', ago(1), 81)]
    rerender(asClient())
    expect(field()).toHaveValue(8)
  })

  it('moves on to the new day at midnight, and says so once a weight is set', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 20, 23, 59, 50) })
    backend.entries = [entry('1', '2026-12-19', 82.4)]
    const { unmount } = render(asClient())
    act(() => vi.advanceTimersByTime(60_000))
    expect(date()).toHaveValue('2026-12-21')
    expect(date()).toHaveAccessibleDescription('')
    fireEvent.change(field(), { target: { value: '82' } })
    act(() => vi.advanceTimersByTime(24 * 60 * 60_000))
    expect(date()).toHaveValue('2026-12-22')
    expect(date()).toHaveAccessibleDescription(t('measurements.newDay', { date: '22 grudnia' }))
    // Not once a day is picked.
    fireEvent.change(date(), { target: { value: '2026-12-20' } })
    expect(date()).toHaveAccessibleDescription('')
    unmount()
  })

  it('keeps a day picked by hand at midnight, also when it was today', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 20, 23, 59, 50) })
    // The others go by today's date, so one of them can be of a day used here.
    backend.entries = [entry('1', '2026-12-13', 82.4)]
    render(asClient())
    fireEvent.change(field(), { target: { value: '82' } })
    fireEvent.change(date(), { target: { value: '2026-12-18' } })
    fireEvent.change(date(), { target: { value: '2026-12-20' } })
    act(() => vi.advanceTimersByTime(60_000))
    expect(date()).toHaveValue('2026-12-20')
    expect(screen.queryByText(/nowy dzień/)).not.toBeInTheDocument()
  })

  it('forgets an error about one day once another is chosen, and names the day when it comes later', async () => {
    render(asClient())
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'DAY_TAKEN' }))
    await userEvent.click(button(t('client.save')))
    expect(screen.getByRole('alert')).toHaveTextContent(t('measurements.justTaken'))
    fireEvent.change(date(), { target: { value: ago(3) } })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()

    const { promise, reject } = Promise.withResolvers<null>()
    backend.mutate.mockReturnValueOnce(promise)
    await userEvent.click(button(t('client.save')))
    fireEvent.change(date(), { target: { value: ago(4) } })
    await act(async () => reject(new ConvexError({ code: 'DAY_TAKEN' })))
    expect(screen.getByRole('alert')).toHaveTextContent(`${dayText(ago(3))}: ${t('measurements.justTaken')}`)
  })

  it('says why it couldn’t save, and keeps what was set', async () => {
    render(asClient())
    fireEvent.change(field(), { target: { value: '81' } })
    for (const [error, text] of [
      [new ConvexError({ code: 'DAY_TAKEN' }), t('measurements.justTaken')],
      [new ConvexError({ code: 'INVALID_DATE' }), t('measurements.wrongDate', { year: 2000 })],
      [new ConvexError({ code: 'INVALID_WEIGHT' }), t('weights.wrongWeight', { min: 20, max: 500 })],
      [new Error('offline'), t('client.failed')],
    ] as const) {
      backend.mutate.mockRejectedValueOnce(error)
      await userEvent.click(button(t('client.save')))
      expect(screen.getByRole('alert')).toHaveTextContent(text)
      expect(field()).toHaveValue(81)
    }
  })

  it('comes first for the client on a phone, and after the graph for the coach and on a computer', () => {
    const order = [t('weights.yours'), 'Od 82,5 do 82,4 kg', t('measurements.entries')]
    const { unmount } = render(asClient())
    expect(headings()).toEqual([order[1], order[0], order[2]])
    unmount()
    setPhone()
    const phone = render(asClient())
    expect(headings()).toEqual(order)
    phone.unmount()
    render(asCoach())
    expect(headings()).toEqual([order[1], 'Nowy wpis: Marek', order[2]])
    expect(screen.getByText('Marek widzi, że to Twój wpis.')).toBeInTheDocument()
  })
})

describe('after a look at the sizes', () => {
  /** Opens the sizes, and then the weight again. */
  const lookAway = async (meanwhile = () => {}) => {
    await userEvent.click(button(t('measurements.views.sizes')))
    expect(screen.queryByLabelText(t('weights.weight'))).not.toBeInTheDocument()
    meanwhile()
    await userEvent.click(button(t('measurements.views.weight')))
  }
  beforeEach(() => window.history.replaceState(null, '', '/measurements'))
  afterEach(() => window.history.replaceState(null, '', '/'))

  it('the graph has the same time, and the form the day and the weight that aren’t saved yet, for both', async () => {
    for (const [address, show] of [['/measurements', asClient], ['/clients/u2/measurements', asCoach]] as const) {
      window.history.replaceState(null, '', address)
      const { unmount } = render(show())
      await userEvent.click(button(t('weights.times.year')))
      fireEvent.change(date(), { target: { value: ago(3) } })
      fireEvent.change(field(), { target: { value: '81.3' } })
      await lookAway()
      expect(button(t('weights.times.year'))).toHaveAttribute('aria-pressed', 'true')
      expect(date()).toHaveValue(ago(3))
      expect(field()).toHaveValue(81.3)
      unmount()
      // Only while the page is open.
      const again = render(show())
      expect(button(t('weights.times.month'))).toHaveAttribute('aria-pressed', 'true')
      expect(field()).toHaveValue(82.4)
      again.unmount()
    }
  })

  it('a weight that was not touched, or is saved, follows the last one', async () => {
    render(asClient())
    await lookAway(() => {
      backend.entries = [entry('5', now, 81), ...backend.entries]
    })
    expect(field()).toHaveValue(81)
    fireEvent.change(field(), { target: { value: '80.7' } })
    await userEvent.click(button(t('client.save')))
    await lookAway(() => {
      backend.entries = backend.entries.with(0, entry('5', now, 80.6))
    })
    expect(field()).toHaveValue(80.6)
    // Set again after saving, and emptied to type another number.
    fireEvent.change(field(), { target: { value: '' } })
    await lookAway()
    expect(field()).toHaveValue(null)
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '80.6')
  })

  it('a weight saved while the sizes were open is not kept, and one that couldn’t be is', async () => {
    render(asClient())
    for (const isSaved of [false, true]) {
      fireEvent.change(field(), { target: { value: '80.7' } })
      const { promise, resolve, reject } = Promise.withResolvers<null>()
      backend.mutate.mockReturnValueOnce(promise)
      await userEvent.click(button(t('client.save')))
      await userEvent.click(button(t('measurements.views.sizes')))
      await act(async () => (isSaved ? resolve(null) : reject(new Error('offline'))))
      await userEvent.click(button(t('measurements.views.weight')))
      expect(field()).toHaveValue(isSaved ? 82.4 : 80.7)
    }
  })

  it('says that a new day began meanwhile under a weight that was set', () => {
    // The others go by today's date, so one of them can be of the day set here.
    backend.entries = []
    vi.useFakeTimers({ now: new Date(2026, 11, 20, 23, 59, 50) })
    render(asClient())
    fireEvent.change(field(), { target: { value: '82' } })
    fireEvent.click(button(t('measurements.views.sizes')))
    act(() => vi.advanceTimersByTime(60_000))
    fireEvent.click(button(t('measurements.views.weight')))
    expect(date()).toHaveValue('2026-12-21')
    expect(field()).toHaveValue(82)
    expect(date()).toHaveAccessibleDescription(t('measurements.newDay', { date: '21 grudnia' }))
  })
})

describe('the graph', () => {
  it('shows a month at first, never breaks, and is told in words', () => {
    render(asClient())
    expect(chart()).toHaveAccessibleName(
      `Waga od ${dayText(ago(5))} do ${dayText(ago(1))}: na początku 82,5 kg, na końcu 82,4 kg. 3 wpisy.`,
    )
    expect(chart().querySelectorAll('[data-dot]')).toHaveLength(3)
    // Three days without an entry are between the first two.
    expect(chart().querySelectorAll('line')).toHaveLength(2)
  })

  it('shows other times, and a single entry as a dot', async () => {
    const { rerender } = render(asClient())
    for (const [time, title] of [['quarter', 'Od 84 do 82,4 kg'], ['year', 'Od 84 do 82,4 kg'], ['all', 'Od 84 do 82,4 kg'], ['month', 'Od 82,5 do 82,4 kg']] as const) {
      await userEvent.click(button(t(`weights.times.${time}`)))
      expect(button(t(`weights.times.${time}`))).toHaveAttribute('aria-pressed', 'true')
      expect(headings()[0]).toBe(title)
    }
    backend.entries = [entry('9', ago(3), 82.4)]
    rerender(asClient())
    expect(headings()[0]).toBe('82,4 kg')
    expect(chart()).toHaveAccessibleName(`Waga ${dayText(ago(3))}: 82,4 kg. Jeden wpis.`)
    expect(chart().querySelectorAll('[data-dot]')).toHaveLength(1)
  })

  it('says when there is nothing in the time shown, and when not everything fits', () => {
    backend.entries = [entry('1', ago(40), 84)]
    const { rerender } = render(asClient())
    expect(headings()[0]).toBe(t('weights.noneInTime'))
    backend.entries = [entry('2', ago(4), 83), entry('1', ago(5), 84)]
    backend.isAll = false
    rerender(asClient())
    expect(screen.getByText(t('weights.newestOnly', { number: 2 }))).toBeInTheDocument()
  })
})

describe('the entries', () => {
  it('say who entered them only when it was a coach, in both languages', async () => {
    const { rerender } = render(asClient())
    expect(rows().map(({ textContent }) => textContent)).toEqual([
      `82,4 kg ${dayText(ago(1))} `,
      `82,2 kg ${dayText(ago(2))}, dodany przez: Jan Nowak `,
      `82,5 kg ${dayText(ago(5))} `,
      `84 kg ${dayText(ago(40))} `,
    ])
    backend.entries = [entry('3', ago(2), 82.2, { isMe: true, name: 'Jan Nowak' })]
    act(() => void setLanguage('en'))
    rerender(asCoach())
    expect(rows()[0]).toHaveAccessibleName(`82.2 kg ${formatPastDay(ago(2), now, 'en')}, added by you Change`)
  })

  it('open with the pencil, to change only what was changed', async () => {
    render(asClient())
    await userEvent.click(rows()[2]!)
    fireEvent.change(sheet().getByLabelText(t('weights.weight')), { target: { value: '82.6' } })
    await userEvent.click(sheet().getByRole('button', { name: t('client.save') }))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('weights:update', { id: '2', kg: 82.6, seen: { date: ago(5), kg: 82.5 } })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText(`Zapisano: 82,6 kg, ${dayText(ago(5))}.`)).toBeInTheDocument()
  })

  it('can’t move to a day that is taken, which is said', async () => {
    render(asClient())
    await userEvent.click(rows()[2]!)
    const day = sheet().getByLabelText(t('measurements.date'))
    expect(sheet().queryByText(/ma już/)).not.toBeInTheDocument()
    fireEvent.change(day, { target: { value: ago(1) } })
    const text = t('weights.taken', { weight: '82,4 kg' })
    expect(sheet().getByText(text)).toBeInTheDocument()
    await userEvent.click(sheet().getByRole('button', { name: t('client.save') }))
    expect(sheet().getByRole('alert')).toHaveTextContent(text)
    expect(backend.mutate).not.toHaveBeenCalled()
    fireEvent.change(day, { target: { value: ago(4) } })
    expect(sheet().queryByRole('alert')).not.toBeInTheDocument()
    await userEvent.click(sheet().getByRole('button', { name: t('client.save') }))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('weights:update', { id: '2', date: ago(4), seen: { date: ago(5), kg: 82.5 } })
  })

  it('can be corrected on a day that has not come here yet', async () => {
    const tomorrow = addDays(now, 1)
    backend.entries = [entry('5', tomorrow, 82)]
    render(asCoach())
    await userEvent.click(rows()[0]!)
    expect(sheet().getByLabelText(t('measurements.date'))).toHaveAttribute('max', tomorrow)
    fireEvent.change(sheet().getByLabelText(t('weights.weight')), { target: { value: '81' } })
    await saveSheet()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('weights:update', { id: '5', kg: 81, seen: { date: tomorrow, kg: 82 } })
  })

  it('say in the form when the other one changes them, keep what was set there and follow in the rest', async () => {
    const { rerender } = render(asClient())
    await userEvent.click(rows()[2]!)
    const weight = () => sheet().getByLabelText(t('weights.weight'))
    const day = () => sheet().getByLabelText(t('measurements.date'))
    fireEvent.change(day(), { target: { value: ago(4) } })
    backend.entries = backend.entries.with(2, entry('2', ago(5), 81, { isMe: false, name: 'Jan Nowak' }))
    rerender(asClient())
    expect(sheet().getByRole('alert')).toHaveTextContent(t('weights.changed', { weight: '81 kg', date: dayText(ago(5)) }))
    expect(day()).toHaveValue(ago(4))
    expect(weight()).toHaveValue(81)

    // The day too, and off the part of the list that is shown.
    fireEvent.change(weight(), { target: { value: '80.5' } })
    backend.unlisted = entry('2', ago(60), 81)
    backend.entries = backend.entries.toSpliced(2, 1)
    rerender(asClient())
    expect(sheet().getByRole('alert')).toHaveTextContent(t('weights.changed', { weight: '81 kg', date: dayText(ago(60)) }))
    expect(day()).toHaveValue(ago(4))
    expect(weight()).toHaveValue(80.5)
    await saveSheet()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('weights:update', {
      id: '2',
      date: ago(4),
      kg: 80.5,
      seen: { date: ago(60), kg: 81 },
    })
  })

  it('say when they were changed at the last moment, and are not taken for changed elsewhere while being saved', async () => {
    const { rerender } = render(asClient())
    await userEvent.click(rows()[2]!)
    fireEvent.change(sheet().getByLabelText(t('weights.weight')), { target: { value: '80' } })
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'WEIGHT_CHANGED' }))
    await saveSheet()
    expect(sheet().getByRole('alert')).toHaveTextContent(t('measurements.justChanged'))

    const { promise, resolve } = Promise.withResolvers<null>()
    backend.mutate.mockReturnValueOnce(promise)
    await saveSheet()
    backend.entries = backend.entries.with(2, entry('2', ago(5), 80))
    rerender(asClient())
    expect(sheet().queryByRole('alert')).not.toBeInTheDocument()
    await act(async () => resolve(null))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('say in the form which weight a day has that was taken at the last moment, until another is chosen', async () => {
    render(asClient())
    await userEvent.click(rows()[2]!)
    const day = sheet().getByLabelText(t('measurements.date'))
    fireEvent.change(day, { target: { value: ago(4) } })
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'DAY_TAKEN', kg: 82.3 }))
    await saveSheet()
    expect(sheet().getByRole('alert')).toHaveTextContent(t('weights.taken', { weight: '82,3 kg' }))
    fireEvent.change(day, { target: { value: ago(3) } })
    expect(sheet().queryByRole('alert')).not.toBeInTheDocument()
  })

  // `act` would render between the steps that follow the answer; a browser doesn't.
  const answerWithoutAct = async (answer: () => void, said: string) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false)
    answer()
    await waitFor(() => expect(screen.getByText(said)).toBeInTheDocument())
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  }
  /** Opens the form of an entry and deletes it there, up to the answer. */
  const startRemoving = async (place: number) => {
    await userEvent.click(rows()[place]!)
    const answer = Promise.withResolvers<boolean>()
    backend.mutate.mockReturnValueOnce(answer.promise)
    await userEvent.click(sheet().getByRole('button', { name: t('measurements.remove') }))
    waitUntilArmed()
    await userEvent.click(sheet().getByRole('button', { name: t('measurements.remove') }))
    return answer
  }

  it('give the focus to the next one once deleted, or to the list without any', async () => {
    const { rerender } = render(asClient())
    const { resolve } = await startRemoving(1)
    backend.entries = backend.entries.toSpliced(1, 1)
    rerender(asClient())
    // Deleted here, so not taken for a change made elsewhere.
    expect(sheet().queryByText(t('measurements.gone'))).not.toBeInTheDocument()
    await answerWithoutAct(() => resolve(true), t('measurements.wasRemoved'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(rows()[1]!.closest('li')).toHaveFocus()
    expect(document.activeElement).toHaveTextContent('82,5 kg')

    backend.entries = backend.entries.slice(0, 1)
    rerender(asClient())
    const last = await startRemoving(0)
    backend.entries = []
    rerender(asClient())
    await answerWithoutAct(() => last.resolve(true), t('measurements.wasRemoved'))
    expect(screen.getByRole('heading', { name: t('measurements.entries') }).closest('section')).toHaveFocus()
  })

  it('stay when they can’t be deleted, which is said, and get the focus back on closing', async () => {
    render(asClient())
    const { reject } = await startRemoving(1)
    await answerWithoutAct(() => reject(new Error('offline')), t('client.failed'))
    await userEvent.click(button(t('sheet.close')))
    expect(rows()).toHaveLength(4)
    expect(rows()[1]).toHaveFocus()
  })

  it('can be closed while being deleted, which leaves the form of another one open', async () => {
    const { rerender } = render(asClient())
    const { resolve } = await startRemoving(1)
    await userEvent.click(button(t('sheet.close')))
    await userEvent.click(rows()[0]!)
    backend.entries = backend.entries.toSpliced(1, 1)
    rerender(asClient())
    await answerWithoutAct(() => resolve(true), t('measurements.wasRemoved'))
    expect(sheet().getByLabelText(t('weights.weight'))).toHaveValue(82.4)
    await userEvent.click(button(t('sheet.close')))
    expect(rows()[0]).toHaveFocus()

    // Without another form, the next one gets the focus.
    const next = await startRemoving(0)
    await userEvent.click(button(t('sheet.close')))
    backend.entries = backend.entries.slice(1)
    rerender(asClient())
    await answerWithoutAct(() => next.resolve(true), t('measurements.wasRemoved'))
    expect(rows()[0]!.closest('li')).toHaveFocus()
  })

  it('are deleted only with a second tap', async () => {
    const { rerender } = render(asClient())
    backend.mutate.mockResolvedValue(true)
    await userEvent.click(rows()[0]!)
    await userEvent.click(sheet().getByRole('button', { name: t('measurements.remove') }))
    expect(backend.mutate).not.toHaveBeenCalled()
    expect(sheet().getByText(t('measurements.removeWarning'))).toBeInTheDocument()
    waitUntilArmed()
    await userEvent.click(sheet().getByRole('button', { name: t('measurements.remove') }))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('weights:remove', { id: '4' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    backend.entries = backend.entries.slice(1)
    rerender(asClient())
    expect(rows()).toHaveLength(3)
    expect(screen.getByText(t('measurements.wasRemoved'))).toBeInTheDocument()
  })

  it('keep the form open when one is deleted elsewhere, and say so at once and on saving', async () => {
    backend.isLoading = true
    const { rerender } = render(asClient())
    await userEvent.click(rows()[0]!)
    // Not while it is only loading.
    expect(sheet().queryByRole('alert')).not.toBeInTheDocument()
    backend.isLoading = false
    rerender(asClient())
    expect(sheet().queryByRole('alert')).not.toBeInTheDocument()
    fireEvent.change(sheet().getByLabelText(t('weights.weight')), { target: { value: '80' } })
    backend.entries = backend.entries.slice(1)
    rerender(asClient())
    expect(sheet().getByRole('alert')).toHaveTextContent(t('measurements.gone'))
    expect(sheet().getByLabelText(t('weights.weight'))).toHaveValue(80)
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'WEIGHT_NOT_FOUND' }))
    await userEvent.click(sheet().getByRole('button', { name: t('client.save') }))
    expect(sheet().getByRole('alert')).toHaveTextContent(t('measurements.gone'))
  })

  it('come a few at a time, by themselves when all that were shown are deleted', async () => {
    backend.status = 'CanLoadMore'
    const { rerender } = render(asClient())
    await userEvent.click(button(t('comments.more')))
    expect(backend.loadMore).toHaveBeenCalledExactlyOnceWith(10)
    backend.entries = []
    rerender(asClient())
    expect(backend.loadMore).toHaveBeenCalledTimes(2)
  })
})

it('is not there for someone who isn’t the client’s coach', () => {
  backend.about = null
  render(asCoach())
  expect(screen.getByText(t('client.notFound'))).toBeInTheDocument()
})

it('says that a coach who has deleted their account is a former one', () => {
  backend.entries = [entry('3', ago(2), 82.2, { isMe: false, name: null, isAuthorGone: true }), entry('2', ago(5), 81, { isMe: false, name: null })]
  render(asClient())
  expect(rows()[0]).toHaveTextContent('dodany przez: Były trener')
  expect(rows()[1]).toHaveTextContent(`dodany przez: ${t('home.noName')}`)
})
