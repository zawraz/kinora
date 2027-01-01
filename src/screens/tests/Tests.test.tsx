import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { ConvexError } from 'convex/values'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../../../convex/_generated/dataModel'
import { addDays } from '../../../convex/model/dates'
import type { Numbers } from '../../../convex/model/tests'
import { formatPastDay, today } from '../../lib/dates'
import { fakeAudio } from '../../test/audio'
import { setPhone } from '../../test/phone'
import { waitUntilArmed } from '../../test/armed'
import { t } from '../../test/t'
import { ClientTests, Tests } from './Tests'
import { HEADER } from '../../test/header'

type Result = { id: string; test: string; date: string; numbers: Numbers; at: number }
const backend = vi.hoisted(() => ({ about: undefined as unknown, results: [] as Result[], mutate: vi.fn() }))
const cache = vi.hoisted(() => new Map<string, unknown>())
/** One answer for the same question, as from the real backend. */
const once = <T,>(name: string, value: T): T => {
  const key = `${name} ${JSON.stringify(value)}`
  if (!cache.has(key)) cache.set(key, value)
  return cache.get(key) as T
}
const of = (test: string) => backend.results.filter((each) => each.test === test).sort((a, b) => (a.date < b.date ? 1 : -1))
vi.mock('convex/react', async (original) => ({
  ...(await original<object>()),
  useQuery: (query: FunctionReference<'query'>, args: { id: string; test: string; date: string } | 'skip') => {
    if (args === 'skip') return undefined
    const name = getFunctionName(query)
    if (name in HEADER) return HEADER[name]
    if (name === 'weights:about') return backend.about
    if (name === 'maxes:about') return null
    if (name === 'tests:latest')
      return ['talk', 'threshold', 'mas'].map((test) => ({ test, last: of(test)[0] ?? null, before: of(test)[1] ?? null }))
    if (name === 'tests:onDay') return of(args.test).find(({ date }) => date === args.date) ?? null
    if (name === 'tests:byId') return backend.results.find(({ id }) => id === args.id) ?? null
    if (name === 'tests:graph') return once(name, of(args.test).map(({ date, numbers }) => ({ day: date, numbers })).reverse())
    throw new Error(name)
  },
  usePaginatedQuery: (_: unknown, { test }: { test: string }) => ({ results: of(test), status: 'Exhausted', loadMore: vi.fn() }),
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))

const id = 'u2' as Id<'users'>
const COACH = 'u1' as Id<'users'>
const now = today()
const ago = (days: number) => addDays(now, -days)
const dayText = (day: string) => formatPastDay(day, now, 'pl')
const name = (test: 'talk' | 'threshold' | 'mas') => t(`tests.builtIn.${test}.name`)
const card = (test: 'talk' | 'threshold' | 'mas') => within(screen.getByRole('region', { name: name(test) }))
const sheet = (title: string) => within(screen.getByRole('dialog', { name: title }))
const open = async (test: 'talk' | 'threshold' | 'mas', button: 'newResult' | 'earlier') => {
  await userEvent.click(card(test).getByRole('button', { name: t(`tests.${button}`) }))
  return sheet(name(test))
}
const save = () => ({ name: t('client.save') })

beforeEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/tests')
  backend.about = { id, name: 'Marek Lis', firstName: 'Marek' }
  backend.results = [
    { id: 'a', test: 'mas', date: ago(20), numbers: { distance: 1420 }, at: 2 },
    { id: 'b', test: 'mas', date: ago(80), numbers: { distance: 1360 }, at: 1 },
    { id: 'c', test: 'threshold', date: ago(10), numbers: { pulse: 168, distance: 6316 }, at: 3 },
  ]
  backend.mutate.mockReset().mockResolvedValue('new')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('the tests', () => {
  it('have their instructions, the latest result and how it changed', () => {
    render(<Tests clientId={id} />)
    expect(screen.getByRole('heading', { level: 1, name: t('area.progress') })).toBeInTheDocument()
    expect(card('mas').getByText(t('tests.builtIn.mas.how'))).toBeInTheDocument()
    expect(card('mas').getByText('1420 m')).toBeInTheDocument()
    expect(card('mas').getByText('17,0 km/h')).toBeInTheDocument()
    expect(card('mas').getByText(t('report.better'))).toBeInTheDocument()
    expect(card('mas').getByText('+60 m')).toBeInTheDocument()
    // The first result has nothing to be better than.
    expect(card('threshold').getByText('4:45 /km')).toBeInTheDocument()
    expect(card('threshold').getByText('Tętno, ostatnie 20 min')).toBeInTheDocument()
    expect(card('threshold').queryByText(t('report.better'))).not.toBeInTheDocument()
    expect(card('talk').getByText(t('tests.none'))).toBeInTheDocument()
    expect(card('talk').queryByRole('button', { name: t('tests.earlier') })).not.toBeInTheDocument()
  })

  it('say about each level only what was measured', () => {
    const { unmount } = render(<Tests clientId={id} />)
    expect(screen.getByText(t('tests.levelsClient'))).toBeInTheDocument()
    const [threshold, mas, ...others] = screen.getAllByRole('listitem')
    expect(others).toEqual([])
    expect(threshold).toHaveTextContent('Tętno: 168 bpmTempo: 4:45 /km z testu 30 minut')
    expect(mas).toHaveTextContent('Prędkość: 17,0 km/h z testu 5 minut')
    expect(mas).not.toHaveTextContent('1420')
    unmount()
    backend.results = []
    render(<ClientTests clientId={id} userId={COACH} />)
    expect(screen.queryByText(t('tests.levels'))).not.toBeInTheDocument()
  })

  it('are the client’s own for their coach, and nobody else’s', () => {
    const { rerender } = render(<ClientTests clientId={id} userId={COACH} />)
    expect(screen.getByText('Marek Lis')).toBeInTheDocument()
    expect(screen.getByText(t('tests.levelsCoach'))).toBeInTheDocument()
    backend.about = null
    rerender(<ClientTests clientId={id} userId={COACH} />)
    expect(screen.queryByText('Marek Lis')).not.toBeInTheDocument()
  })
})

describe('the tests on a phone', () => {
  const header = (test: 'talk' | 'threshold' | 'mas') => within(card(test).getByRole('heading')).getByRole('button')
  const areOpen = () => (['talk', 'threshold', 'mas'] as const).filter((test) => header(test).getAttribute('aria-expanded') === 'true')

  it('are closed, with the name and the latest result, and only one opens at a time', async () => {
    setPhone()
    render(<Tests clientId={id} />)
    expect(areOpen()).toEqual([])
    expect(header('mas')).toHaveAccessibleName('5 minut MAS Dystans:1420 m Prędkość:17,0 km/h')
    expect(header('talk')).toHaveAccessibleName(`${name('talk')} ${t('tests.none')}`)
    // What is inside is out of reach.
    expect(card('mas').queryByRole('button', { name: t('tests.newResult') })).not.toBeInTheDocument()
    const panel = document.getElementById(header('mas').getAttribute('aria-controls')!)!
    expect(within(panel).getByText(t('tests.builtIn.mas.how')).closest('[inert]')).not.toBeNull()
    await userEvent.click(header('mas'))
    expect(areOpen()).toEqual(['mas'])
    expect(within(panel).getByRole('button', { name: t('tests.newResult') })).toBeInTheDocument()
    expect(within(panel).getByText('+60 m')).toBeInTheDocument()
    await userEvent.click(header('talk'))
    expect(areOpen()).toEqual(['talk'])
    // The header has said it.
    expect(card('talk').getAllByText(t('tests.none'))).toHaveLength(1)
    await userEvent.click(header('talk'))
    expect(areOpen()).toEqual([])
  })

  it('stay open while their results change, and give the focus back after a sheet', async () => {
    setPhone()
    // jsdom's dialog doesn't do it; the browser returns it to the button, which must still be there.
    const { rerender } = render(<Tests clientId={id} />)
    await userEvent.click(header('talk'))
    const button = card('talk').getByRole('button', { name: t('tests.newResult') })
    await userEvent.click(button)
    backend.results = [...backend.results, { id: 'd', test: 'talk', date: now, numbers: { pulse: 148, speed: 105 }, at: 9 }]
    rerender(<Tests clientId={id} />)
    await userEvent.click(sheet(name('talk')).getByRole('button', { name: t('sheet.close') }))
    expect(areOpen()).toEqual(['talk'])
    expect(card('talk').getByRole('button', { name: t('tests.newResult') })).toBe(button)
    expect(header('talk')).toHaveAccessibleName(/148/)
  })

  it('are whole cards again once the window is wide', () => {
    let isWide = false
    const listeners = new Set<() => void>()
    vi.stubGlobal('matchMedia', () => ({
      get matches() {
        return !isWide
      },
      addEventListener: (_: string, listener: () => void) => listeners.add(listener),
      removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
    }))
    render(<Tests clientId={id} />)
    expect(header('mas')).toBeInTheDocument()
    isWide = true
    act(() => listeners.forEach((listener) => listener()))
    expect(card('mas').getByRole('button', { name: t('tests.newResult') })).toBeInTheDocument()
    expect(document.querySelector('[aria-expanded], [inert]')).toBeNull()
  })

  it('scroll along when the pressed one would leave the screen, as one above it closes', async () => {
    setPhone()
    const scrollBy = vi.fn()
    vi.stubGlobal('scrollBy', scrollBy)
    render(<Tests clientId={id} />)
    await userEvent.click(header('talk'))
    expect(scrollBy).not.toHaveBeenCalled()
    header('mas').getBoundingClientRect = () => ({ top: -200 }) as DOMRect
    await userEvent.click(header('mas'))
    // Not to the bar all at once: only what it slid up since it was pressed.
    expect(scrollBy).not.toHaveBeenCalled()
    header('talk').getBoundingClientRect = vi.fn().mockReturnValueOnce({ top: -20 }).mockReturnValue({ top: -200 })
    await userEvent.click(header('talk'))
    await waitFor(() => expect(scrollBy).toHaveBeenCalledWith(0, -180))
    scrollBy.mockClear()
    // From further down it goes up to the bar.
    header('mas').getBoundingClientRect = vi.fn().mockReturnValueOnce({ top: 300 }).mockReturnValue({ top: -200 })
    await userEvent.click(header('mas'))
    await waitFor(() => expect(scrollBy).toHaveBeenCalledWith(0, -200))
  })
})

describe('a new result', () => {
  it('is empty, marks the last time and works out the speed', async () => {
    render(<Tests clientId={id} />)
    const form = await open('mas', 'newResult')
    const field = form.getByLabelText('Dystans')
    expect(field).toHaveValue(null)
    expect(form.getByRole('slider')).toHaveAttribute('aria-valuetext', '–, ostatnio: 1420')
    expect(form.getByLabelText(t('measurements.date'))).toHaveValue(now)
    fireEvent.submit(field.closest('form')!)
    expect(backend.mutate).not.toHaveBeenCalled()
    fireEvent.change(field, { target: { value: '1450' } })
    expect(form.getByText('17,4 km/h')).toBeInTheDocument()
    await userEvent.click(form.getByRole('button', save()))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('tests:save', { clientId: id, test: 'mas', date: now, numbers: { distance: 1450 }, seen: null })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText(`Zapisano: 1450 m, 17,4 km/h, ${dayText(now)}.`)).toBeInTheDocument()
  })

  it('needs everything the test measures, and stores the speed in tenths', async () => {
    render(<Tests clientId={id} />)
    const form = await open('talk', 'newResult')
    fireEvent.change(form.getByLabelText('Tętno'), { target: { value: '148' } })
    fireEvent.submit(form.getByLabelText('Tętno').closest('form')!)
    expect(backend.mutate).not.toHaveBeenCalled()
    fireEvent.change(form.getByLabelText('Prędkość'), { target: { value: '10.5' } })
    await userEvent.click(form.getByRole('button', save()))
    expect(backend.mutate).toHaveBeenCalledWith('tests:save', expect.objectContaining({ numbers: { pulse: 148, speed: 105 } }))
  })

  it('has the name of a ruler above it once, which is also the field’s', async () => {
    render(<Tests clientId={id} />)
    const form = await open('threshold', 'newResult')
    expect(form.getByText('Tętno, ostatnie 20 min')).not.toHaveClass('sr-only')
    expect(form.getByLabelText('Tętno, ostatnie 20 min')).toHaveRole('spinbutton')
  })

  it('says before saving that it replaces the one of that day', async () => {
    render(<Tests clientId={id} />)
    const form = await open('mas', 'newResult')
    fireEvent.change(form.getByLabelText(t('measurements.date')), { target: { value: ago(20) } })
    expect(form.getByText(t('tests.replaces', { result: '1420 m, 17,0 km/h' }))).toBeInTheDocument()
    fireEvent.change(form.getByLabelText('Dystans'), { target: { value: '1450' } })
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'DAY_TAKEN' }))
    await userEvent.click(form.getByRole('button', save()))
    expect(form.getByText(t('measurements.justTaken'))).toBeInTheDocument()
    expect(form.getByLabelText('Dystans')).toHaveValue(1450)
    await userEvent.click(form.getByRole('button', save()))
    expect(backend.mutate).toHaveBeenLastCalledWith('tests:save', expect.objectContaining({ date: ago(20), seen: { id: 'a', numbers: { distance: 1420 } } }))
  })
})

describe('earlier results', () => {
  it('are a graph that never breaks, and a list', async () => {
    render(<Tests clientId={id} />)
    const history = await open('mas', 'earlier')
    const graph = history.getByRole('img', { name: /^Dystans od/ })
    expect(graph.querySelectorAll('[data-dot]')).toHaveLength(2)
    expect(graph.querySelectorAll('line')).toHaveLength(1)
    const rows = within(history.getByRole('list')).getAllByRole('button')
    expect(rows[0]).toHaveTextContent(`${dayText(ago(20))} Dystans: 1420 mPrędkość: 17,0 km/h`)
    expect(rows).toHaveLength(2)
  })

  it('are corrected there, only in what was changed', async () => {
    render(<ClientTests clientId={id} userId={COACH} />)
    const history = await open('threshold', 'earlier')
    await userEvent.click(within(history.getByRole('list')).getByRole('button'))
    const form = sheet(t('tests.changeTitle'))
    expect(form.getByLabelText('Tętno, ostatnie 20 min')).toHaveValue(168)
    fireEvent.change(form.getByLabelText('Dystans'), { target: { value: '' } })
    fireEvent.submit(form.getByLabelText('Dystans').closest('form')!)
    expect(form.getByText(t('tests.invalid'))).toBeInTheDocument()
    fireEvent.change(form.getByLabelText('Dystans'), { target: { value: '6400' } })
    await userEvent.click(form.getByRole('button', save()))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('tests:update', {
      id: 'c',
      numbers: { pulse: 168, distance: 6400 },
      seen: { date: ago(10), numbers: { pulse: 168, distance: 6316 } },
    })
    // Back in the history.
    expect(screen.queryByRole('dialog', { name: t('tests.changeTitle') })).not.toBeInTheDocument()
    expect(sheet(name('threshold')).getByText(new RegExp('^Zapisano'))).toBeInTheDocument()
  })

  it('keep what was set when they change elsewhere, and say so', async () => {
    const { rerender } = render(<Tests clientId={id} />)
    const history = await open('threshold', 'earlier')
    await userEvent.click(within(history.getByRole('list')).getByRole('button'))
    const form = sheet(t('tests.changeTitle'))
    fireEvent.change(form.getByLabelText('Dystans'), { target: { value: '6400' } })
    backend.results = [{ id: 'c', test: 'threshold', date: ago(10), numbers: { pulse: 170, distance: 6300 }, at: 3 }]
    act(() => rerender(<Tests clientId={id} />))
    expect(form.getByText(t('tests.changed', { result: '170 bpm, 4:46 /km', date: dayText(ago(10)) }))).toBeInTheDocument()
    expect(form.getByLabelText('Tętno, ostatnie 20 min')).toHaveValue(170)
    expect(form.getByLabelText('Dystans')).toHaveValue(6400)
  })

  it('can be deleted after a second press', async () => {
    render(<Tests clientId={id} />)
    const history = await open('threshold', 'earlier')
    await userEvent.click(within(history.getByRole('list')).getByRole('button'))
    const form = sheet(t('tests.changeTitle'))
    await userEvent.click(form.getByRole('button', { name: t('measurements.remove') }))
    expect(backend.mutate).not.toHaveBeenCalled()
    waitUntilArmed()
    await userEvent.click(form.getByRole('button', { name: t('measurements.remove') }))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('tests:remove', { id: 'c' })
  })
})

describe('the timer of a test', () => {
  const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }))
  const wait = (seconds: number) => act(() => vi.advanceTimersByTime(seconds * 1000))
  const startMas = () => t('tests.startTimer', { time: '5 min' })
  const begin = () => {
    fireEvent.click(card('mas').getByRole('button', { name: t('tests.newResult') }))
    press(startMas())
  }
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2027, 0, 13, 17, 30) })
    // The others go by today's date, so one of them can be of a day used here.
    backend.results = [
      { id: 'a', test: 'mas', date: '2026-12-24', numbers: { distance: 1420 }, at: 2 },
      { id: 'b', test: 'mas', date: '2026-10-25', numbers: { distance: 1360 }, at: 1 },
      { id: 'c', test: 'threshold', date: '2027-01-03', numbers: { pulse: 168, distance: 6316 }, at: 3 },
    ]
  })

  it('is only for a test with a set time', () => {
    render(<Tests clientId={id} />)
    fireEvent.click(card('talk').getByRole('button', { name: t('tests.newResult') }))
    expect(screen.queryByRole('button', { name: /^Uruchom stoper/ })).not.toBeInTheDocument()
  })

  it('asks for the result once the time is up, for the day it began, and is gone when that is saved', async () => {
    render(<Tests clientId={id} />)
    begin()
    expect(window.location.pathname).toBe('/tests/mas/timer')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('ostatnio 1420 m')).toBeInTheDocument()
    wait(192)
    expect(screen.getByRole('timer')).toHaveTextContent('1:48')
    wait(109)
    expect(window.location.pathname).toBe('/tests')
    const form = sheet(name('mas'))
    expect(form.getByText('Minęło 5 min')).toHaveFocus()
    expect(form.queryByRole('button', { name: startMas() })).not.toBeInTheDocument()
    expect(form.getByLabelText(t('measurements.date'))).toHaveValue('2027-01-13')
    fireEvent.change(form.getByLabelText('Dystans'), { target: { value: '1450' } })
    vi.useRealTimers()
    await userEvent.click(form.getByRole('button', save()))
    expect(backend.mutate).toHaveBeenCalledWith('tests:save', expect.objectContaining({ date: '2027-01-13', numbers: { distance: 1450 } }))
    expect(localStorage).toHaveLength(0)
  })

  it('asks for it also when it is stopped, and saves nothing by itself', () => {
    render(<Tests clientId={id} />)
    begin()
    wait(192)
    press(t('tests.stop'))
    expect(sheet(name('mas')).getByText('Przerwano po 3:12')).toBeInTheDocument()
    expect(backend.mutate).not.toHaveBeenCalled()
    // Closing the form keeps it, and discarding it leaves room for another try.
    press(t('sheet.close'))
    expect(card('mas').queryByRole('button', { name: t('tests.newResult') })).not.toBeInTheDocument()
    fireEvent.click(card('mas').getByRole('button', { name: 'Wpisz wynik' }))
    expect(screen.getByText('Przerwano po 3:12')).toBeInTheDocument()
    press(t('endurance.discard'))
    wait(1)
    press(t('endurance.discardSure'))
    expect(screen.getByRole('button', { name: startMas() })).toHaveFocus()
    expect(localStorage).toHaveLength(0)
  })

  it('is heard when it starts and when its time is up', () => {
    const { pitches } = fakeAudio()
    render(<Tests clientId={id} />)
    begin()
    wait(1)
    expect(pitches.splice(0)).toEqual([880, 1319])
    for (let second = 0; second < 299; second++) wait(1)
    expect(pitches).toEqual([740, 740, 740, 988, 988, 659])
    vi.unstubAllGlobals()
  })

  it('says what its result needs', () => {
    render(<Tests clientId={id} />)
    begin()
    expect(screen.getByText(/wpisz przebyty dystans$/)).toBeInTheDocument()
    wait(1)
    press(t('tests.stop'))
    press(t('sheet.close'))
    fireEvent.click(card('threshold').getByRole('button', { name: t('tests.newResult') }))
    press(t('tests.startTimer', { time: '30 min' }))
    expect(screen.getByText(/wpisz tętno i przebyty dystans$/)).toBeInTheDocument()
  })

  it('waits for its result on the card, also when it ends while the page is open', () => {
    render(<ClientTests clientId={id} userId={COACH} />)
    begin()
    press(t('client.back'))
    expect(card('mas').getByRole('button', { name: t('endurance.toTimer') })).toBeInTheDocument()
    wait(301)
    fireEvent.click(card('mas').getByRole('button', { name: 'Wpisz wynik' }))
    expect(sheet(name('mas')).getByText('Minęło 5 min')).toBeInTheDocument()
  })

  it('is seen to have ended when the phone is unlocked, which stops clocks while it is locked', () => {
    render(<Tests clientId={id} />)
    begin()
    press(t('client.back'))
    expect(card('mas').getByRole('button', { name: t('endurance.toTimer') })).toBeInTheDocument()
    vi.setSystemTime(Date.now() + 400_000)
    fireEvent(document, new Event('visibilitychange'))
    expect(card('mas').getByRole('button', { name: 'Wpisz wynik' })).toBeInTheDocument()
  })

  it.each(['computer', 'phone'])('gives the focus to the card of its test once the form it opened is closed, on a %s', (device) => {
    if (device === 'phone') setPhone()
    render(<Tests clientId={id} />)
    if (device === 'phone') fireEvent.click(screen.getByRole('button', { name: new RegExp(`^${name('mas')}`) }))
    begin()
    wait(301)
    press(t('sheet.close'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(
      device === 'phone' ? screen.getByRole('button', { name: new RegExp(`^${name('mas')}`) }) : screen.getByRole('region', { name: name('mas') }),
    ).toHaveFocus()
  })

  describe('that is discarded a day later', () => {
    const discardLater = (day?: string) => {
      render(<Tests clientId={id} />)
      begin()
      wait(192)
      press(t('tests.stop'))
      press(t('sheet.close'))
      vi.setSystemTime(new Date(2027, 0, 14, 9, 0))
      fireEvent.click(card('mas').getByRole('button', { name: /wynik$/ }))
      const date = screen.getByLabelText(t('measurements.date'))
      expect(date).toHaveValue('2027-01-13')
      if (day) fireEvent.change(date, { target: { value: day } })
      press(t('endurance.discard'))
      wait(1)
      press(t('endurance.discardSure'))
      return date
    }

    it('leaves the form at today', () => {
      expect(discardLater()).toHaveValue('2027-01-14')
    })

    it('leaves a day that was chosen', () => {
      expect(discardLater('2027-01-10')).toHaveValue('2027-01-10')
    })
  })

  it('goes on while the page is left, and is right after the app was closed', () => {
    const page = render(<Tests clientId={id} />)
    begin()
    wait(60)
    press(t('client.back'))
    expect(window.location.pathname).toBe('/tests')
    fireEvent.click(card('mas').getByRole('button', { name: t('endurance.toTimer') }))
    expect(screen.getByRole('timer')).toHaveTextContent('4:00')
    page.unmount()
    vi.setSystemTime(Date.now() + 3_600_000)
    render(<Tests clientId={id} />)
    expect(sheet(name('mas')).getByText('Minęło 5 min')).toBeInTheDocument()
  })

  it('is one for each client of a coach', () => {
    window.history.replaceState(null, '', '/clients/u2/tests')
    const page = render(<ClientTests clientId={id} userId={COACH} />)
    begin()
    expect(window.location.pathname).toBe('/clients/u2/tests/mas/timer')
    page.unmount()
    window.history.replaceState(null, '', '/clients/u3/tests')
    backend.about = { id: 'u3', name: 'Ewa', firstName: 'Ewa' }
    render(<ClientTests clientId="u3" userId={COACH} />)
    expect(card('mas').getByRole('button', { name: t('tests.newResult') })).toBeInTheDocument()
  })

  it('leads nowhere without one', () => {
    window.history.replaceState(null, '', '/tests/mas/timer')
    render(<Tests clientId={id} />)
    expect(window.location.pathname).toBe('/tests')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
