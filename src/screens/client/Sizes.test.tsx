import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { ConvexError } from 'convex/values'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { addDays } from '../../../convex/model/dates'
import type { Sizes } from '../../../convex/model/sizes'
import type { Id } from '../../../convex/_generated/dataModel'
import { setLanguage } from '../../i18n'
import { formatPastDay, today } from '../../lib/dates'
import { goTo } from '../../lib/path'
import { waitUntilArmed } from '../../test/armed'
import { t } from '../../test/t'
import { ClientMeasurements, Measurements } from './Measurements'

type Entry = { id: string; date: string; sizes: Sizes; at: number; addedBy: { isMe: boolean; name: string | null; isAuthorGone?: boolean } | null }
const backend = vi.hoisted(() => ({
  /** The newest first, as the list is. */
  entries: [] as Entry[],
  /** One the list has not come to. */
  unlisted: null as Entry | null,
  isAll: true,
  mutate: vi.fn(),
}))
vi.mock('convex/react', async (original) => ({
  ...(await original<object>()),
  useQuery: (query: FunctionReference<'query'>, args: { id: string; date: string } | 'skip') => {
    if (args === 'skip') return undefined
    const name = getFunctionName(query)
    if (name === 'weights:about') return { id: 'u2', name: 'Marek Lis', firstName: 'Marek' }
    if (name === 'sizes:last') return backend.entries[0] ?? null
    if (name === 'sizes:onDay') return backend.entries.find(({ date }) => date === args.date) ?? null
    if (name === 'sizes:byId') return backend.unlisted ?? backend.entries.find(({ id }) => id === args.id) ?? null
    if (name === 'sizes:graph') return { points: backend.entries.map(({ date, sizes }) => ({ day: date, sizes })).reverse(), isAll: backend.isAll }
    return name === 'weights:graph' ? { points: [], isAll: true } : null
  },
  usePaginatedQuery: (query: FunctionReference<'query'>) => ({
    results: getFunctionName(query) === 'sizes:entries' ? backend.entries : [],
    status: 'Exhausted',
    loadMore: vi.fn(),
  }),
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))

const now = today()
const ago = (days: number) => addDays(now, -days)
const dayText = (day: string) => formatPastDay(day, now, 'pl')
const entry = (id: string, date: string, sizes: Sizes, addedBy: Entry['addedBy'] = null): Entry => ({ id, date, sizes, at: 0, addedBy })
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const press = (name: string | RegExp) => userEvent.click(button(name))
const sheet = () => within(screen.getByRole('dialog'))
const part = (title: string) => within(screen.getByRole('heading', { name: title }).closest('section')!)
const listed = () => part(t('sizes.shown')).getAllByRole('button')
const rows = () => part(t('measurements.entries')).getAllByRole('button')
const chart = () => screen.getByRole('img', { name: /^Zmiana od/ })
const dots = (measure: string) => chart().querySelector(`[data-dots=${measure}] path`)?.getAttribute('d')?.match(/M/g)?.length ?? 0

/** Every test has a client of its own, as what is entered stays until it is saved. */
let id: Id<'users'>
let count = 0
const asClient = () => <Measurements clientId={id} />
const asCoach = () => <ClientMeasurements clientId="u2" />
const at = (address: string) => window.history.replaceState(null, '', address)

beforeEach(() => {
  id = `client${count++}` as Id<'users'>
  at('/measurements/sizes')
  backend.entries = [
    entry('3', ago(7), { chest: 104, waist: 84 }),
    entry('2', ago(20), { waist: 85, arm: 37 }, { isMe: false, name: 'Jan Nowak' }),
    entry('1', ago(40), { chest: 103.2, waist: 87, arm: 36 }),
  ]
  backend.unlisted = null
  backend.isAll = true
  backend.mutate.mockReset().mockResolvedValue(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(async () => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  at('/')
  await setLanguage('pl')
})

describe('the banner', () => {
  const banner = () => button(t('sizes.measure')).closest('section')!
  it('says it is time once a week has passed, or before the first time', () => {
    const { rerender } = render(asClient())
    expect(banner()).toHaveTextContent('Czas na pomiary. Ostatnie były tydzień temu.')
    expect(banner()).toHaveClass('bg-signal')
    backend.entries = [entry('4', ago(6), { waist: 84 }), ...backend.entries]
    rerender(asClient())
    expect(banner()).toHaveTextContent(`Ostatnie pomiary: ${dayText(ago(6))}, wpis dodany przez Ciebie.`)
    expect(banner()).not.toHaveClass('bg-signal')
    backend.entries = []
    rerender(asClient())
    expect(banner()).toHaveTextContent('Czas na pomiary. Nie ma jeszcze żadnych pomiarów.')
  })

  it('stays quiet for the coach, who measures for the client', async () => {
    at('/clients/u2/measurements/sizes')
    render(asCoach())
    const mine = button('Nowy wpis: Marek')
    expect(mine.closest('section')).toHaveTextContent(`Ostatnie pomiary: ${dayText(ago(7))}, wpis dodany przez: Marek.`)
    expect(mine.closest('section')).not.toHaveClass('bg-signal')
    await userEvent.click(mine)
    expect(window.location.pathname).toBe('/clients/u2/measurements/measure')
    // Under the title, or beside the progress where the screen is low.
    expect(screen.getAllByText('Marek Lis')).toHaveLength(2)
  })
})

describe('the graph', () => {
  it('has a dot only for what was measured, and tells the change in words', () => {
    render(asClient())
    expect(chart()).toHaveAccessibleName(
      `Zmiana od ${dayText(ago(40))} do ${dayText(ago(7))}: Ramię od 36,0 cm do 37,0 cm, Klatka od 103,2 cm do 104,0 cm, Talia od 87,0 cm do 84,0 cm.`,
    )
    // Between the common point and the last dot: the chest was skipped in the middle entry.
    expect([dots('waist'), dots('chest')]).toEqual([1, 0])
    expect(chart().querySelector('[data-line=chest] path')!.getAttribute('d')!.match(/[ML]/g)).toEqual(['M', 'L'])
    expect([...chart().querySelectorAll('[data-label]')].map(({ textContent }) => textContent)).toEqual(['Ramię37,0 cm', 'Klatka104,0 cm', 'Talia84,0 cm'])
  })

  it('leaves out what is tapped in the list, also after a look at the weight, and keeps the colours', async () => {
    render(asClient())
    expect(listed().map((row) => row.getAttribute('aria-pressed'))).toEqual(['true', 'true', 'true'])
    expect(listed()[0]).toHaveAccessibleName('Klatka na początku: 103,2\u00a0cm 104,0 cm')
    const colour = () => chart().querySelector('[data-line=waist] path:last-child')!.getAttribute('stroke')
    expect(colour()).toBe('#111111')
    await userEvent.click(listed()[0]!)
    expect(listed()[0]).toHaveAttribute('aria-pressed', 'false')
    expect(chart()).not.toHaveAccessibleName(/Klatka/)
    expect(colour()).toBe('#111111')
    await press(t('measurements.views.weight'))
    expect(window.location.pathname).toBe('/measurements')
    await press(t('measurements.views.sizes'))
    expect(window.location.pathname).toBe('/measurements/sizes')
    expect(chart()).not.toHaveAccessibleName(/Klatka/)
    await userEvent.click(listed()[0]!)
    expect(chart()).toHaveAccessibleName(/Klatka/)
  })

  it('leaves it out also after new ones were entered, for both', async () => {
    for (const [address, show] of [['/measurements', asClient], ['/clients/u2/measurements', asCoach]] as const) {
      at(`${address}/sizes`)
      const { unmount } = render(show())
      await userEvent.click(listed()[0]!)
      await userEvent.click(button(address === '/measurements' ? t('sizes.measure') : 'Nowy wpis: Marek'))
      expect(window.location.pathname).toBe(`${address}/measure`)
      act(() => goTo(`${address}/sizes`))
      expect(listed()[0]).toHaveAttribute('aria-pressed', 'false')
      expect(chart()).not.toHaveAccessibleName(/Klatka/)
      unmount()
    }
  })

  it('says the first day of what was measured first later than the others', async () => {
    backend.entries = [entry('4', ago(1), { chest: 105, calf: 38.5 }), entry('3', ago(7), { calf: 38 }), ...backend.entries.slice(1)]
    render(asClient())
    const later = `na początku, ${dayText(ago(7))}: 38,0 cm`
    expect(listed().map(({ textContent }) => textContent!.replaceAll('\u00a0', ' '))).toEqual([
      expect.stringContaining('na początku: 103,2 cm'),
      expect.stringContaining('na początku: 36,0 cm'),
      expect.stringContaining('na początku: 87,0 cm'),
      expect.stringContaining(later),
    ])
    expect(chart()).toHaveAccessibleName(expect.stringContaining(`Łydka od 38,0 cm (${dayText(ago(7))}) do 38,5 cm`))
    expect(chart()).toHaveAccessibleName(expect.stringContaining('Klatka od 103,2 cm do 105,0 cm'))
    // Alone, the graph begins on that day.
    for (const row of listed().slice(0, 3)) await userEvent.click(row)
    expect(chart()).toHaveAccessibleName(/Łydka od 38,0 cm do 38,5 cm/)
    expect(listed()[3]).toHaveTextContent('na początku: 38,0 cm')
  })

  it('says why it is empty: none chosen, measured only once, or never', async () => {
    const { rerender } = render(asClient())
    for (const row of listed()) await userEvent.click(row)
    expect(screen.getByText(t('sizes.noneShown'))).toBeInTheDocument()
    for (const row of listed()) await userEvent.click(row)
    backend.entries = backend.entries.slice(2)
    rerender(asClient())
    expect(screen.getByText(t('sizes.onceText'))).toBeInTheDocument()
    backend.entries = []
    rerender(asClient())
    expect(screen.getByText(t('sizes.noneText'))).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: t('sizes.shown') })).not.toBeInTheDocument()
  })

  it('says when not every entry fits', () => {
    backend.isAll = false
    render(asClient())
    expect(screen.getByText(/najnowsze wpisy, a jest ich 8000/)).toBeInTheDocument()
  })
})

describe('the entries', () => {
  const field = (measure: 'chest' | 'waist' | 'arm') => sheet().getByLabelText(t(`sizes.names.${measure}`))
  const date = () => sheet().getByLabelText(t('measurements.date'))
  const type = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } })
  const save = () => userEvent.click(sheet().getByRole('button', { name: t('client.save') }))
  const seen = { date: ago(20), sizes: { waist: 85, arm: 37 } }

  it('say how much was measured, and by whom when it was the coach, in both languages', async () => {
    const { rerender } = render(asClient())
    expect(rows().map(({ textContent }) => textContent!.trim().replace(/\s+/g, ' '))).toEqual([
      `${dayText(ago(7))} 2 wymiary`,
      `${dayText(ago(20))} 2 wymiary, wpis dodany przez: Jan Nowak`,
      `${dayText(ago(40))} 3 wymiary`,
    ])
    await act(() => setLanguage('en'))
    backend.entries = [entry('9', ago(8), { waist: 84 }, { isMe: true, name: 'Jan' })]
    rerender(asClient())
    expect(screen.getByRole('button', { name: `${formatPastDay(ago(8), now, 'en')} 1 measurement, added by you Change` })).toBeInTheDocument()
  })

  it('are changed as a whole, where an emptied field is no longer measured', async () => {
    render(asClient())
    await userEvent.click(rows()[1]!)
    expect(field('chest')).toHaveValue(null)
    type(field('arm'), '')
    type(field('waist'), '85.2')
    await save()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('sizes:update', { id: '2', sizes: { waist: 85.2 }, seen })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText(t('sizes.saved', { date: dayText(ago(20)) }))).toBeInTheDocument()
  })

  it('need something measured, and a day that is free', async () => {
    render(asClient())
    await userEvent.click(rows()[1]!)
    type(field('arm'), '')
    type(field('waist'), '')
    await save()
    expect(sheet().getByRole('alert')).toHaveTextContent(t('sizes.nothingToSave'))
    type(field('waist'), '85')
    type(date(), ago(7))
    await save()
    expect(sheet().getByRole('alert')).toHaveTextContent('Ten dzień ma już inny wpis: 2 wymiary.')
    expect(backend.mutate).not.toHaveBeenCalled()
    type(date(), ago(8))
    expect(sheet().queryByRole('alert')).not.toBeInTheDocument()
  })

  it('can be corrected on a day that has not come here yet', async () => {
    const tomorrow = addDays(now, 1)
    backend.entries = [entry('5', tomorrow, { waist: 84 })]
    render(asClient())
    await userEvent.click(rows()[0]!)
    expect(date()).toHaveAttribute('max', tomorrow)
  })

  it('say in the form when the other one changes them, and follow only where nothing was typed', async () => {
    const { rerender } = render(asClient())
    await userEvent.click(rows()[1]!)
    type(field('waist'), '86')
    backend.unlisted = entry('2', ago(21), { waist: 85.5, chest: 104 })
    rerender(asClient())
    expect(sheet().getByRole('alert')).toHaveTextContent(
      `W międzyczasie zmieniono. ${dayText(ago(21))}, Klatka: 104,0 cm, Ramię: bez pomiaru, Talia: 85,5 cm.`,
    )
    expect([field('waist'), field('chest'), field('arm')].map((input) => (input as HTMLInputElement).value)).toEqual(['86', '104.0', ''])
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'SIZES_CHANGED' }))
    await save()
    expect(backend.mutate).toHaveBeenCalledWith('sizes:update', {
      id: '2',
      sizes: { waist: 86, chest: 104 },
      seen: expect.objectContaining({ date: ago(21), sizes: { waist: 85.5, chest: 104 } }),
    })
    expect(sheet().getByText(t('measurements.justChanged'))).toBeInTheDocument()
  })

  it('say at once in the form when the other one deletes them, with what was seen last', async () => {
    const { rerender } = render(asClient())
    await userEvent.click(rows()[1]!)
    type(field('arm'), '38')
    backend.unlisted = entry('2', ago(20), { waist: 85.5, arm: 37 })
    rerender(asClient())
    backend.unlisted = null
    backend.entries = backend.entries.toSpliced(1, 1)
    rerender(asClient())
    expect(sheet().getByRole('alert')).toHaveTextContent(t('measurements.gone'))
    // There is nothing left to delete.
    expect(sheet().queryByRole('button', { name: t('measurements.remove') })).not.toBeInTheDocument()
    expect([field('arm'), field('waist')].map((input) => (input as HTMLInputElement).value)).toEqual(['38', '85.5'])
    await act(() => setLanguage('en'))
    expect(sheet().getByRole('alert')).toHaveTextContent('This entry has been deleted in the meantime.')
  })

  // `act` would render between the steps that follow the answer; a browser doesn't.
  const answerWithoutAct = async (answer: () => void, said: string) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false)
    answer()
    await waitFor(() => expect(screen.getByText(said)).toBeInTheDocument())
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  }
  const startRemoving = async (place: number) => {
    await userEvent.click(rows()[place]!)
    const answer = Promise.withResolvers<boolean>()
    backend.mutate.mockReturnValueOnce(answer.promise)
    await userEvent.click(sheet().getByRole('button', { name: t('measurements.remove') }))
    expect(backend.mutate).not.toHaveBeenCalled()
    waitUntilArmed()
    await userEvent.click(sheet().getByRole('button', { name: t('measurements.remove') }))
    return answer
  }

  it('are deleted with a second tap, and give the focus to the next one', async () => {
    const { rerender } = render(asClient())
    const { resolve } = await startRemoving(1)
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('sizes:remove', { id: '2' })
    backend.entries = backend.entries.toSpliced(1, 1)
    rerender(asClient())
    // Deleted here, so not taken for a change made elsewhere.
    expect(sheet().queryByText(t('measurements.gone'))).not.toBeInTheDocument()
    await answerWithoutAct(() => resolve(true), t('measurements.wasRemoved'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(rows()[1]!.closest('li')).toHaveFocus()
  })

  it('are not said to be deleted when they were gone already, but gone', async () => {
    const { rerender } = render(asClient())
    const { resolve } = await startRemoving(1)
    backend.entries = backend.entries.toSpliced(1, 1)
    rerender(asClient())
    await answerWithoutAct(() => resolve(false), t('measurements.gone'))
    expect(screen.queryByText(t('measurements.wasRemoved'))).not.toBeInTheDocument()
    await press(t('sheet.close'))
    expect(rows()[1]!.closest('li')).toHaveFocus()
  })

  it('stay when they can’t be deleted, which is said, and get the focus back on closing', async () => {
    render(asClient())
    const { reject } = await startRemoving(1)
    await answerWithoutAct(() => reject(new Error('offline')), t('client.failed'))
    await press(t('sheet.close'))
    expect(rows()[1]).toHaveFocus()
  })

  it('can be closed while being deleted, which leaves the form of another one open', async () => {
    const { rerender } = render(asClient())
    const { resolve } = await startRemoving(1)
    await press(t('sheet.close'))
    await userEvent.click(rows()[0]!)
    backend.entries = backend.entries.toSpliced(1, 1)
    rerender(asClient())
    await answerWithoutAct(() => resolve(true), t('measurements.wasRemoved'))
    expect(field('waist')).toHaveValue(84)
  })
})

describe('the cards', () => {
  const next = () => button(t('report.next'))
  const goOn = () => userEvent.click(next())
  const skip = () => press(t('sizes.skip'))
  const save = () => button(t('client.save'))
  const field = () => screen.getByRole<HTMLInputElement>('spinbutton')
  const type = (value: string) => fireEvent.change(field(), { target: { value } })
  const date = () => screen.getByLabelText<HTMLInputElement>(t('measurements.date'))
  const place = (measure: 'chest' | 'arm' | 'waist') => screen.getByText(t(`sizes.places.${measure}`), { selector: '.md\\:hidden' })
  const checked = () => screen.getAllByRole('listitem').map(({ textContent }) => textContent!.trim().replace(/\s+/g, ' '))
  /** Skips from the first card to the last, but sets what is given. */
  const enter = async (sizes: Record<number, string>) => {
    for (let card = 0; card < 7; card++) {
      if (sizes[card] === undefined) await skip()
      else {
        type(sizes[card]!)
        await goOn()
      }
    }
  }
  beforeEach(() => at('/measurements/measure'))

  it('start at the last value of each, and save only what wasn’t skipped', async () => {
    render(asClient())
    expect(place('chest')).toBeInTheDocument()
    expect(field()).toHaveValue(104)
    expect(screen.getByText(/^Ostatnio/)).toHaveTextContent(`Ostatnio, ${dayText(ago(7))}: 104,0 cm`)
    await goOn()
    // Never measured: empty, and only skipping goes on.
    expect(field()).toHaveValue(null)
    expect(next()).toBeDisabled()
    expect(screen.queryByText(/^Ostatnio/)).not.toBeInTheDocument()
    await skip()
    // Not in the newest entry.
    expect(place('arm')).toBeInTheDocument()
    expect(screen.getByText(/^Ostatnio/)).toHaveTextContent(`Ostatnio, ${dayText(ago(20))}: 37,0 cm`)
    screen.getByRole('slider').focus()
    await userEvent.keyboard('{ArrowRight}')
    expect(field()).toHaveValue(37.1)
    await goOn()
    for (let card = 3; card < 7; card++) await skip()
    expect(checked()).toEqual([
      '104,0 cm tyle co ostatnio Klatka',
      'Pominięte Barki',
      '37,1 cm więcej niż ostatnio Ramię',
      'Pominięte Talia',
      'Pominięte Biodra',
      'Pominięte Udo',
      'Pominięte Łydka',
    ])
    expect(date()).toHaveValue(now)
    await userEvent.click(save())
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('sizes:save', { clientId: id, date: now, sizes: { chest: 104, arm: 37.1 }, seen: null })
    await waitFor(() => expect(window.location.pathname).toBe('/measurements/sizes'))
    expect(screen.getByText(`Zapisano: ${dayText(now)}.`)).toHaveAttribute('role', 'status')
  })

  it('go back and to any card with its pencil, from which "Next" leads on, and skipping forgets what was set', async () => {
    render(asClient())
    type('105')
    await goOn()
    await press(t('report.previous'))
    expect(field()).toHaveValue(105)
    await goOn()
    for (let card = 1; card < 7; card++) await skip()
    await press(/^105,0 cm .*Klatka/)
    await skip()
    await press(t('report.previous'))
    // Not the last value again, which "Next" would then save as today's.
    expect(field()).toHaveValue(null)
    expect(next()).toBeDisabled()
    expect(within(screen.getByRole('main')).getByRole('status')).toHaveTextContent(/^Pominięte$/)
    expect(screen.getByText(/^Ostatnio/)).toHaveTextContent('104,0 cm')
    type('103')
    await goOn()
    expect(screen.getByRole('heading', { name: t('sizes.names.shoulders') })).toBeInTheDocument()
  })

  it('don’t say that a number which is no size was skipped, after going on and back', async () => {
    render(asClient())
    await goOn()
    type('999')
    expect(next()).toBeDisabled()
    await press(t('report.previous'))
    await goOn()
    expect(field()).toHaveValue(null)
    expect(next()).toBeDisabled()
    expect(within(screen.getByRole('main')).getByRole('status')).toHaveTextContent(/^Ustaw miarkę/)
    await skip()
    await press(t('report.previous'))
    expect(within(screen.getByRole('main')).getByRole('status')).toHaveTextContent(/^Pominięte$/)
  })

  it('keep what was skipped out of the entry, also on the way back to the end from an earlier card', async () => {
    render(asClient())
    await goOn()
    await skip()
    await goOn()
    // The waist, which has a last value.
    for (let card = 3; card < 7; card++) await skip()
    await press(/^37,0 cm .*Ramię/)
    type('37.4')
    await goOn()
    expect(place('waist')).toBeInTheDocument()
    expect(next()).toBeDisabled()
    // Resting at the last value isn't setting it, nor is a number that was taken away again.
    fireEvent.submit(field().form!)
    type('85')
    type('')
    await press(t('report.previous'))
    await goOn()
    expect(field()).toHaveValue(null)
    expect(next()).toBeDisabled()
    for (let card = 3; card < 7; card++) await skip()
    await userEvent.click(save())
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('sizes:save', { clientId: id, date: now, sizes: { chest: 104, arm: 37.4 }, seen: null })
  })

  it('say at the end whether each is more, less or the same as the last time, but not what was skipped or never measured', async () => {
    render(asClient())
    await enter({ 0: '104', 1: '120', 2: '37.1', 3: '83.9' })
    expect(checked().slice(0, 5)).toEqual([
      '104,0 cm tyle co ostatnio Klatka',
      '120,0 cm Barki',
      '37,1 cm więcej niż ostatnio Ramię',
      '83,9 cm mniej niż ostatnio Talia',
      'Pominięte Biodra',
    ])
    await act(() => setLanguage('en'))
    expect(checked()[0]).toBe('104.0 cm same as last time Chest')
    expect(checked()[2]).toBe('37.1 cm more than last time Arm')
    expect(checked()[3]).toBe('83.9 cm less than last time Waist')
    await userEvent.click(save())
    expect(backend.mutate).toHaveBeenCalledWith('sizes:save', { clientId: id, date: now, sizes: { chest: 104, shoulders: 120, arm: 37.1, waist: 83.9 }, seen: null })
  })

  it('keep what was entered when left, also half way', async () => {
    const { unmount } = render(asClient())
    await goOn()
    type('121.5')
    unmount()
    render(asClient())
    expect(screen.getByRole('heading', { name: t('sizes.names.shoulders') })).toBeInTheDocument()
    expect(field()).toHaveValue(121.5)
    await press(t('report.previous'))
    expect(field()).toHaveValue(104)
  })

  it('begin anew once saved', async () => {
    const { unmount } = render(asClient())
    await enter({ 0: '105' })
    await userEvent.click(save())
    unmount()
    at('/measurements/measure')
    render(asClient())
    expect(field()).toHaveValue(104)
  })

  it('say to a screen reader for which day they were saved, for the coach too, and not when it failed', async () => {
    at('/clients/u2/measurements/measure')
    render(asCoach())
    await enter({ 0: '105' })
    fireEvent.change(date(), { target: { value: ago(3) } })
    backend.mutate.mockRejectedValueOnce(new Error('offline'))
    await userEvent.click(save())
    expect(screen.queryByText(/^Zapisano/)).not.toBeInTheDocument()
    // The same element all along, or what comes into it would not be read out.
    const said = screen.getAllByRole('status').find(({ textContent }) => textContent === '')!
    await userEvent.click(save())
    await waitFor(() => expect(window.location.pathname).toBe('/clients/u2/measurements/sizes'))
    expect(said).toBeInTheDocument()
    expect(said).toHaveTextContent(`Zapisano: ${dayText(ago(3))}.`)
  })

  it('refuse to save nothing, or what is no size', async () => {
    render(asClient())
    type('9')
    expect(next()).toBeDisabled()
    await enter({})
    expect(screen.getByText(t('sizes.allSkipped'))).toBeInTheDocument()
    expect(save()).toBeDisabled()
  })

  it('say by the date that the whole entry of that day is replaced', async () => {
    const { rerender } = render(asClient())
    await enter({ 0: '105' })
    expect(date()).toHaveAccessibleDescription('')
    fireEvent.change(date(), { target: { value: ago(20) } })
    expect(date()).toHaveAccessibleDescription(/^Ten dzień ma już wpis: Ramię 37,0; Talia 85,0 \(cm\)\./)
    // Changed by the other one while this is open.
    backend.entries = backend.entries.with(1, entry('2', ago(20), { waist: 85.5, arm: 37 }))
    rerender(asClient())
    expect(date()).toHaveAccessibleDescription(/Talia 85,5 \(cm\)/)
    await userEvent.click(save())
    expect(backend.mutate).toHaveBeenCalledWith('sizes:save', {
      clientId: id,
      date: ago(20),
      sizes: { chest: 105 },
      seen: { id: '2', sizes: { waist: 85.5, arm: 37 } },
    })
  })

  it('say why they couldn’t be saved, until another day is chosen, and keep everything', async () => {
    render(asClient())
    await enter({ 0: '105' })
    for (const [error, text] of [
      [new ConvexError({ code: 'DAY_TAKEN', count: 2 }), t('measurements.justTaken')],
      [new Error('offline'), t('client.failed')],
    ] as const) {
      backend.mutate.mockRejectedValueOnce(error)
      await userEvent.click(save())
      expect(screen.getByRole('alert')).toHaveTextContent(text)
    }
    fireEvent.change(date(), { target: { value: ago(3) } })
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(checked()[0]).toBe('105,0 cm więcej niż ostatnio Klatka')
    expect(window.location.pathname).toBe('/measurements/measure')
  })

  it('move on to the new day at midnight and say so, but not from a day picked by hand', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 20, 23, 59, 50) })
    // The others go by today's date, so one of them can be of a day used here.
    backend.entries = [entry('3', '2026-12-13', { chest: 104, waist: 84 })]
    render(asClient())
    type('105')
    fireEvent.click(next())
    for (let card = 1; card < 7; card++) fireEvent.click(button(t('sizes.skip')))
    act(() => vi.advanceTimersByTime(60_000))
    expect(date()).toHaveValue('2026-12-21')
    expect(date()).toHaveAccessibleDescription(t('measurements.newDay', { date: '21 grudnia' }))
    fireEvent.change(date(), { target: { value: '2026-12-18' } })
    fireEvent.change(date(), { target: { value: '2026-12-21' } })
    act(() => vi.advanceTimersByTime(24 * 60 * 60_000))
    expect(date()).toHaveValue('2026-12-21')
    expect(date()).toHaveAccessibleDescription('')
  })
})

it('says that a coach who has deleted their account is a former one, on the card and in the list', () => {
  const addedBy = { isMe: false, name: null, isAuthorGone: true }
  backend.entries = [entry('3', now, { waist: 84 }, addedBy)]
  render(asClient())
  expect(rows()[0]).toHaveTextContent('wpis dodany przez: Były trener')
  expect(document.body).toHaveTextContent(t('sizes.lastBy', { name: 'Były trener' }))
})
