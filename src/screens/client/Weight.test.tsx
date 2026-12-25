import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { ConvexError } from 'convex/values'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addDays } from '../../../convex/model/dates'
import type { Id } from '../../../convex/_generated/dataModel'
import { setLanguage } from '../../i18n'
import { formatPastDay, today } from '../../lib/dates'
import { setPhone } from '../../test/phone'
import { t } from '../../test/t'
import { ClientMeasurements, Measurements } from './Measurements'

type Entry = { id: string; date: string; kg: number; at: number; addedBy: { isMe: boolean; name: string | null } | null }
const backend = vi.hoisted(() => ({
  about: undefined as unknown,
  /** The newest first, as the list is. */
  entries: [] as Entry[],
  isAll: true,
  status: 'Exhausted',
  loadMore: vi.fn(),
  mutate: vi.fn(),
}))
vi.mock('convex/react', async (original) => ({
  ...(await original<object>()),
  useQuery: (query: FunctionReference<'query'>, args: { date: string; from: string | null } | 'skip') => {
    if (args === 'skip') return undefined
    const name = getFunctionName(query)
    if (name === 'weights:about') return backend.about
    if (name === 'weights:last') return backend.entries[0]?.kg ?? null
    if (name === 'weights:onDay') return backend.entries.find(({ date }) => date === args.date) ?? null
    const points = backend.entries.filter(({ date }) => args.from === null || date >= args.from).map(({ date, kg }) => ({ day: date, kg })).reverse()
    // One answer for the same question, as from the real one.
    return JSON.stringify(points) === JSON.stringify(graph.points) && graph.isAll === backend.isAll
      ? graph
      : (graph = { points, isAll: backend.isAll })
  },
  usePaginatedQuery: () => ({ results: backend.entries, status: backend.status, loadMore: backend.loadMore }),
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))
let graph: { points: { day: string; kg: number }[]; isAll: boolean } = { points: [], isAll: true }

const id = 'u2' as Id<'users'>
const now = today()
const ago = (days: number) => addDays(now, -days)
const dayText = (day: string) => formatPastDay(day, now, 'pl')
const entry = (id: string, date: string, kg: number, addedBy: Entry['addedBy'] = null): Entry => ({ id, date, kg, at: 0, addedBy })
const button = (name: string) => screen.getByRole('button', { name })
const field = () => screen.getByLabelText<HTMLInputElement>(t('weights.weight'))
const date = () => screen.getByLabelText<HTMLInputElement>(t('weights.date'))
const rows = () => within(screen.getByRole('list')).getAllByRole('button')
const chart = () => screen.getByRole('img', { name: /^Waga/ })
const sheet = () => within(screen.getByRole('dialog'))
const headings = () => screen.getAllByRole('heading', { level: 2 }).map(({ textContent }) => textContent)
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
  backend.status = 'Exhausted'
  graph = { points: [], isAll: true }
  backend.loadMore.mockReset()
  backend.mutate.mockReset().mockResolvedValue(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(async () => {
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
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('weights:save', { clientId: id, date: now, kg: 82.1, isReplacing: false })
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
    expect(headings()).toContain(t('weights.none'))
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
    expect(backend.mutate).toHaveBeenCalledWith('weights:save', { clientId: id, date: ago(2), kg: 82.4, isReplacing: true })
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

  it('says why it couldn’t save, and keeps what was set', async () => {
    render(asClient())
    fireEvent.change(field(), { target: { value: '81' } })
    for (const [error, text] of [
      [new ConvexError({ code: 'DAY_TAKEN' }), t('weights.justTaken')],
      [new ConvexError({ code: 'INVALID_DATE' }), t('weights.wrongDate', { year: 2000 })],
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
    const order = [t('weights.yours'), 'Od 82,5 do 82,4 kg', t('weights.entries')]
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
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('weights:update', { id: '2', kg: 82.6 })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText(`Zapisano: 82,6 kg, ${dayText(ago(5))}.`)).toBeInTheDocument()
  })

  it('can’t move to a day that is taken, which is said', async () => {
    render(asClient())
    await userEvent.click(rows()[2]!)
    const day = sheet().getByLabelText(t('weights.date'))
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
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('weights:update', { id: '2', date: ago(4) })
  })

  it('are deleted only with a second tap', async () => {
    const { rerender } = render(asClient())
    await userEvent.click(rows()[0]!)
    await userEvent.click(sheet().getByRole('button', { name: t('weights.remove') }))
    expect(backend.mutate).not.toHaveBeenCalled()
    expect(sheet().getByRole('alert')).toHaveTextContent(t('weights.removeWarning'))
    await userEvent.click(sheet().getByRole('button', { name: t('weights.remove') }))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('weights:remove', { id: '4' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    backend.entries = backend.entries.slice(1)
    rerender(asClient())
    expect(rows()).toHaveLength(3)
    expect(screen.getByText(t('weights.wasRemoved'))).toBeInTheDocument()
  })

  it('keep the form open when one is deleted elsewhere, and say so on saving', async () => {
    const { rerender } = render(asClient())
    await userEvent.click(rows()[0]!)
    backend.entries = backend.entries.slice(1)
    rerender(asClient())
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'WEIGHT_NOT_FOUND' }))
    await userEvent.click(sheet().getByRole('button', { name: t('client.save') }))
    expect(sheet().getByRole('alert')).toHaveTextContent(t('weights.gone'))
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
