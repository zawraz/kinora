import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { ConvexError } from 'convex/values'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../../../convex/_generated/dataModel'
import type { TestFields } from '../../../convex/model/ownTests'
import type { Numbers } from '../../../convex/model/tests'
import { setPhone } from '../../test/phone'
import { t } from '../../test/t'
import { ClientTests, Tests } from './Tests'
import { HEADER } from '../../test/header'

type Result = { id: string; date: string; numbers: Numbers; at: number }
const backend = vi.hoisted(() => ({
  about: null as unknown,
  own: [] as unknown[],
  test: null as unknown,
  takenOff: [] as unknown[],
  /** The newest first. */
  results: [] as Result[],
  mutate: vi.fn(),
}))
vi.mock('convex/react', async (original) => ({
  ...(await original<object>()),
  useQuery: (query: FunctionReference<'query'>, args: { id: string; date: string } | 'skip') => {
    if (args === 'skip') return undefined
    const name = getFunctionName(query)
    if (name in HEADER) return HEADER[name]
    if (name === 'weights:about') return backend.about
    if (name === 'maxes:about') return null
    if (name === 'ownTests:list') return backend.own
    if (name === 'clientTests:takenOff') return backend.takenOff
    if (name === 'tests:latest') {
      const { results } = backend
      const own = { test: 'k1', own: backend.test, last: results[0] ?? null, before: results[1] ?? null }
      return [...['talk', 'threshold', 'mas'].map((test) => ({ test, last: null, before: null, own: null })), ...(backend.test ? [own] : [])]
    }
    if (name === 'tests:onDay') return backend.results.find(({ date }) => date === args.date) ?? null
    if (name === 'tests:byId') return backend.results.find(({ id }) => id === args.id) ?? null
    if (name === 'tests:graph') return graph()
    throw new Error(name)
  },
  usePaginatedQuery: () => ({ results: backend.results, status: 'Exhausted', loadMore: vi.fn() }),
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))
const ABOUT = { id: 'u2', name: 'Marek Lis', firstName: 'Marek' }
let points: { day: string; numbers: Numbers }[] = []
const graph = () => points

const id = 'u2' as Id<'users'>
const COACH = 'u1' as Id<'users'>
const HOME = '/clients/u2/tests'
const WALK: TestFields = {
  name: 'Spacer farmera',
  how: 'Dwa odważniki po 32 kg.',
  measures: [
    { what: 'distance', unit: 'm' },
    { what: 'time', unit: 's' },
  ],
  decides: { what: 'distance', isLessBetter: false },
}
const SLED: TestFields = { name: 'Sanki', how: 'Hala.', measures: [{ what: 'time', unit: 'min' }, { what: 'weight' }], decides: { what: 'time', isLessBetter: true } }
const setResults = (...results: Result[]) => {
  backend.results = results
  points = results.map(({ date, numbers }) => ({ day: date, numbers })).reverse()
}
const coachPage = () => render(<ClientTests clientId={id} userId={COACH} />)
const card = () => within(screen.getByRole('region', { name: 'Spacer farmera' }))
const press = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }))
const sheet = () => within(screen.getAllByRole('dialog').at(-1)!)
const how = () => sheet().getByLabelText<HTMLTextAreaElement>(t('tests.how'))
const save = () => userEvent.click(sheet().getByRole('button', { name: t('client.save') }))

beforeEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', HOME)
  backend.own = [{ id: 'o1', ...WALK }, { id: 'o2', ...SLED }]
  backend.test = { ...WALK, how: 'Dwa odważniki po 28 kg.', isMine: true }
  backend.takenOff = []
  backend.about = ABOUT
  setResults({ id: 'b', date: '2026-12-20', numbers: { distance: 85, time: 72 }, at: 2 }, { id: 'a', date: '2026-12-05', numbers: { distance: 95, time: 80 }, at: 1 })
  backend.mutate.mockReset().mockResolvedValue('new')
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('a coach’s own test on a client’s page', () => {
  it('looks like the others, with whose it is and, for the coach, a pencil', () => {
    const { unmount } = coachPage()
    expect(card().getByText('Dwa odważniki po 28 kg.')).toBeInTheDocument()
    expect(card().getByText('85 m')).toBeInTheDocument()
    expect(card().getByText('72 s')).toBeInTheDocument()
    expect(card().getByText(t('report.worse'))).toBeInTheDocument()
    expect(card().getByText('−10 m')).toBeInTheDocument()
    expect(card().getByText('Twój')).toBeInTheDocument()
    expect(card().getByRole('button', { name: 'Marek, zmień test: Spacer farmera' })).toBeInTheDocument()
    // It says nothing about the levels of endurance trainings.
    expect(screen.queryByText(t('tests.levels'))).not.toBeInTheDocument()
    unmount()
    window.history.replaceState(null, '', '/tests')
    render(<Tests clientId={id} />)
    expect(card().getByText('Od trenera')).toBeInTheDocument()
    expect(card().queryByRole('button', { name: /zmień test/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('tests.add') })).not.toBeInTheDocument()
  })

  it('isn’t called theirs when another coach added it', () => {
    backend.test = { ...WALK, isMine: false }
    coachPage()
    expect(card().queryByText('Twój')).not.toBeInTheDocument()
    expect(card().getByRole('button', { name: /zmień test/ })).toBeInTheDocument()
  })
})

describe('a coach’s own test on a phone', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('has whose it is, how to do it with the pencil, the numbers, the date and the buttons, in this order', async () => {
    setPhone()
    coachPage()
    const header = within(card().getByRole('heading')).getByRole('button')
    expect(header).toHaveAccessibleName('Spacer farmera Dystans:85 m Czas:72 s')
    await userEvent.click(header)
    const panel = document.getElementById(header.getAttribute('aria-controls')!)!
    const inOrder = [
      within(panel).getByText('Twój'),
      within(panel).getByText('Dwa odważniki po 28 kg.'),
      within(panel).getByRole('button', { name: 'Marek, zmień test: Spacer farmera' }),
      within(panel).getByText('85 m'),
      within(panel).getByText('−10 m'),
      within(panel).getByRole('button', { name: t('tests.newResult') }),
      within(panel).getByRole('button', { name: t('tests.earlier') }),
    ]
    inOrder.slice(1).forEach((each, index) =>
      expect(inOrder[index]!.compareDocumentPosition(each) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy(),
    )
  })
})

describe('adding a test', () => {
  it('takes one of the coach’s, adjusted for the client', async () => {
    coachPage()
    await press(t('tests.add'))
    expect(sheet().queryByRole('button', { name: t('client.save') })).not.toBeInTheDocument()
    await press('Spacer farmera Dystans, czas')
    expect(how()).toHaveValue(WALK.how)
    fireEvent.change(how(), { target: { value: 'Dwa odważniki po 28 kg.' } })
    // Looking at another one loses nothing.
    await press('Sanki Czas, ciężar')
    expect(how()).toHaveValue('Hala.')
    await press('Spacer farmera Dystans, czas')
    await save()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('clientTests:add', {
      clientId: id,
      ownId: 'o1',
      fields: { ...WALK, how: 'Dwa odważniki po 28 kg.' },
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Dodano: Spacer farmera.')).toBeInTheDocument()
  })

  it('goes on with a test made on the way', async () => {
    backend.own = []
    coachPage()
    await press(t('tests.add'))
    expect(sheet().getByText(t('tests.noOwn'))).toBeInTheDocument()
    await press(t('tests.makeNew'))
    expect(window.location.pathname).toBe(`${HOME}/new`)
    expect(screen.getByRole('heading', { level: 1, name: t('tests.newTitle') })).toBeInTheDocument()
    fireEvent.change(screen.getByLabelText(t('tests.name')), { target: { value: 'Sanki' } })
    fireEvent.change(screen.getByLabelText(t('tests.how')), { target: { value: 'Hala.' } })
    await press('Ciężar, kg')
    backend.mutate.mockImplementation(async () => {
      backend.own = [{ id: 'o3', ...SLED }]
      return 'o3'
    })
    await press(t('tests.saveOwn'))
    await waitFor(() => expect(window.location.pathname).toBe(HOME))
    expect(sheet().getByRole('button', { name: /^Sanki/ })).toHaveAttribute('aria-pressed', 'true')
    expect(how()).toHaveValue('Hala.')
  })

  it.each([
    { on: 'a phone, where it is below the list', isPhone: true, block: 'start' },
    { on: 'a desktop, where it is beside the list', isPhone: false, block: 'nearest' },
  ])('brings the form into sight on $on, also in browsers that answer with a promise', async ({ isPhone, block }) => {
    // jsdom has none. An effect would take the promise for its cleanup, and closing the form would fail.
    const scroll = vi.fn(() => Promise.resolve())
    Object.assign(Element.prototype, { scrollIntoView: scroll })
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: isPhone && query.includes('max-width'),
      addEventListener: () => {},
      removeEventListener: () => {},
    }))
    try {
      const { unmount } = coachPage()
      if (isPhone) await press(/^Spacer farmera/)
      // It is at the top of its own sheet, under the title.
      await press('Marek, zmień test: Spacer farmera')
      await userEvent.click(sheet().getByRole('button', { name: t('client.cancel') }))
      expect(scroll).not.toHaveBeenCalled()
      await press(t('tests.add'))
      await press(/^Sanki/)
      expect(scroll).toHaveBeenCalledExactlyOnceWith({ block })
      expect(unmount).not.toThrow()
    } finally {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
      vi.unstubAllGlobals()
    }
  })

  it('gives it a name for the client', async () => {
    coachPage()
    await press(t('tests.add'))
    await press(/^Sanki/)
    const name = sheet().getByLabelText(t('tests.name'))
    expect(name).toHaveValue('Sanki')
    fireEvent.change(name, { target: { value: '  ' } })
    await save()
    expect(backend.mutate).not.toHaveBeenCalled()
    fireEvent.change(name, { target: { value: 'Sanki 60 kg' } })
    await save()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('clientTests:add', { clientId: id, ownId: 'o2', fields: { ...SLED, name: 'Sanki 60 kg' } })
    expect(screen.getByText('Dodano: Sanki 60 kg.')).toBeInTheDocument()
  })

  it('brings back one that was taken off, with its own fields', async () => {
    const { unmount } = coachPage()
    await press(t('tests.add'))
    expect(sheet().queryByText(t('tests.takenOff'))).not.toBeInTheDocument()
    unmount()
    const before: TestFields = { ...WALK, name: 'Spacer 24 kg', how: 'Dwa odważniki po 24 kg.' }
    backend.takenOff = [{ id: 'k9', ...before, isMine: true }]
    coachPage()
    await press(t('tests.add'))
    expect(sheet().getAllByRole('heading', { level: 3 }).map(({ textContent }) => textContent)).toEqual([t('tests.takenOff'), t('tests.own')])
    await press(/^Spacer 24 kg/)
    expect(how()).toHaveValue(before.how)
    fireEvent.change(how(), { target: { value: 'Bez pasków.' } })
    await save()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('clientTests:restore', { id: 'k9', fields: { ...before, how: 'Bez pasków.' }, seen: before })
    expect(screen.getByText('Dodano: Spacer 24 kg.')).toBeInTheDocument()
  })

  it('leads to changing one of the coach’s, and goes on with it changed', async () => {
    coachPage()
    await press(t('tests.add'))
    await press(/^Spacer farmera/)
    fireEvent.change(sheet().getByLabelText(t('tests.name')), { target: { value: 'Spacer Marka' } })
    await press('Zmień swój test: Spacer farmera')
    expect(window.location.pathname).toBe(`${HOME}/own/o1`)
    fireEvent.change(screen.getByLabelText(t('tests.how')), { target: { value: 'Dwa po 40 kg.' } })
    backend.mutate.mockImplementation(async () => {
      backend.own = [{ id: 'o1', ...WALK, how: 'Dwa po 40 kg.' }, { id: 'o2', ...SLED }]
      return null
    })
    await press(t('tests.saveOwn'))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('ownTests:update', { id: 'o1', fields: { ...WALK, how: 'Dwa po 40 kg.' }, seen: WALK })
    await waitFor(() => expect(window.location.pathname).toBe(HOME))
    expect(sheet().getByRole('button', { name: /^Spacer farmera/ })).toHaveAttribute('aria-pressed', 'true')
    expect(how()).toHaveValue('Dwa po 40 kg.')
    // What was adjusted for the client stays.
    expect(sheet().getByLabelText(t('tests.name'))).toHaveValue('Spacer Marka')
  })

  it('says when the chosen one is gone', async () => {
    const { rerender } = coachPage()
    await press(t('tests.add'))
    await press(/^Sanki/)
    backend.own = []
    act(() => rerender(<ClientTests clientId={id} userId={COACH} />))
    expect(sheet().getByText(t('tests.gone'))).toBeInTheDocument()
  })

  it('says when there are too many, and stays open', async () => {
    coachPage()
    await press(t('tests.add'))
    await press(/^Sanki/)
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'TOO_MANY_TESTS' }))
    await save()
    expect(sheet().getByText(t('tests.tooManyOfClient', { max: 30 }))).toBeInTheDocument()
  })
})

describe('adjusting a client’s test', () => {
  const open = () => press('Marek, zmień test: Spacer farmera')

  it('says whose it is under the title, in full', async () => {
    const { unmount } = coachPage()
    await open()
    expect(sheet().getByText('Wersja dla: Marek Lis')).toBeInTheDocument()
    expect(sheet().queryByRole('heading', { name: /^Wersja dla/ })).not.toBeInTheDocument()
    await userEvent.click(sheet().getByRole('button', { name: t('client.cancel') }))
    // Where one is added it stays a heading, with the first name.
    await press(t('tests.add'))
    await press(/^Sanki/)
    expect(sheet().getByRole('heading', { name: 'Wersja dla: Marek' })).toBeInTheDocument()
    unmount()
    backend.about = { ...ABOUT, name: null, firstName: null }
    coachPage()
    await press('Zmień test podopiecznego: Spacer farmera')
    expect(sheet().queryByText(/^Wersja dla/)).not.toBeInTheDocument()
  })

  it('says when it changes meanwhile, and overwrites that only once the coach has been told', async () => {
    const { rerender } = coachPage()
    await open()
    fireEvent.change(how(), { target: { value: 'Bez pasków.' } })
    const changeElsewhere = (fields: object) => {
      backend.test = { ...WALK, ...fields, isMine: true }
      act(() => rerender(<ClientTests clientId={id} userId={COACH} />))
    }
    expect(sheet().queryByText(t('tests.changedMeanwhile'))).not.toBeInTheDocument()
    const now = { ...WALK, how: 'Trzy odważniki.', measures: [{ what: 'distance', unit: 'km' }] }
    changeElsewhere(now)
    expect(sheet().getByText(t('tests.changedMeanwhile'))).toBeInTheDocument()
    // What wasn't touched shows the change, and what was stays.
    expect(sheet().getByLabelText('Dystans, jednostka')).toHaveValue('km')
    expect(how()).toHaveValue('Bez pasków.')
    const fields = { ...now, how: 'Bez pasków.' }
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'TEST_CHANGED' }))
    await save()
    expect(backend.mutate).toHaveBeenLastCalledWith('clientTests:update', { id: 'k1', fields, seen: { ...WALK, how: 'Dwa odważniki po 28 kg.' } })
    expect(sheet().getByText(t('tests.justChanged'))).toBeInTheDocument()
    expect(sheet().queryByText(t('tests.changedMeanwhile'))).not.toBeInTheDocument()
    // Another change is said again.
    changeElsewhere({ ...now, how: 'Cztery odważniki.' })
    expect(sheet().getByText(t('tests.changedMeanwhile'))).toBeInTheDocument()
    changeElsewhere(now)
    await save()
    expect(backend.mutate).toHaveBeenLastCalledWith('clientTests:update', { id: 'k1', fields, seen: now })
    expect(screen.getByText('Zmieniono: Spacer farmera.')).toBeInTheDocument()
  })

  it('says nothing of the coach’s own test, which may be deleted by now', async () => {
    coachPage()
    await open()
    expect(sheet().queryByText(t('tests.copy', { name: 'Marek' }))).not.toBeInTheDocument()
    await userEvent.click(sheet().getByRole('button', { name: t('client.cancel') }))
    await press(t('tests.add'))
    await press(/^Spacer farmera/)
    expect(sheet().getByText(t('tests.copy', { name: 'Marek' }))).toBeInTheDocument()
  })

  it('gives it another name', async () => {
    coachPage()
    await open()
    fireEvent.change(sheet().getByLabelText(t('tests.name')), { target: { value: 'Spacer 28 kg' } })
    await save()
    const seen = { ...WALK, how: 'Dwa odważniki po 28 kg.' }
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('clientTests:update', { id: 'k1', fields: { ...seen, name: 'Spacer 28 kg' }, seen })
    expect(screen.getByText('Zmieniono: Spacer 28 kg.')).toBeInTheDocument()
  })

  it.each([
    { has: 'results', results: 1, warning: 'tests.takeOffWithResults' as const },
    { has: 'no results', results: 0, warning: 'tests.takeOffWarning' as const },
  ])('takes one with $has off in two steps', async ({ results, warning }) => {
    if (results === 0) setResults()
    const { rerender } = coachPage()
    await open()
    expect(sheet().queryByText(t(warning))).not.toBeInTheDocument()
    await press(t('tests.takeOff'))
    expect(backend.mutate).not.toHaveBeenCalled()
    expect(sheet().getByText(t(warning))).toBeInTheDocument()
    // The card may go away before the answer comes.
    let answer = () => {}
    backend.mutate.mockImplementation(() => new Promise<void>((resolve) => (answer = resolve)))
    await press(t('tests.takeOff'))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('clientTests:remove', { id: 'k1' })
    backend.test = null
    act(() => rerender(<ClientTests clientId={id} userId={COACH} />))
    expect(sheet().queryByText(t('tests.gone'))).not.toBeInTheDocument()
    // Still what it said when it was tapped.
    expect(sheet().getByText(t(warning))).toBeInTheDocument()
    await act(async () => answer())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText('Zdjęto: Spacer farmera.')).toBeInTheDocument()
    expect(document.activeElement).not.toBe(document.body)
  })

  it('says when it was taken off elsewhere, and keeps what was typed', async () => {
    const { rerender } = coachPage()
    await open()
    fireEvent.change(how(), { target: { value: 'Bez pasków.' } })
    backend.test = null
    act(() => rerender(<ClientTests clientId={id} userId={COACH} />))
    expect(sheet().getByText(t('tests.gone'))).toBeInTheDocument()
    expect(how()).toHaveValue('Bez pasków.')
  })

  it('says when it has just been changed', async () => {
    coachPage()
    await open()
    fireEvent.change(how(), { target: { value: 'Bez pasków.' } })
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'TEST_CHANGED' }))
    await save()
    expect(sheet().getByText(t('tests.justChanged'))).toBeInTheDocument()
    expect(how()).toHaveValue('Bez pasków.')
  })
})

describe('its time in minutes', () => {
  const inMinutes = (...results: Result[]) => {
    backend.test = { ...WALK, measures: [{ what: 'time', unit: 'min' }, { what: 'pulse' }], decides: { what: 'time', isLessBetter: true }, isMine: false }
    setResults(...results)
  }
  const openNew = () => userEvent.click(card().getByRole('button', { name: t('tests.newResult') }))
  const starts = () => sheet().queryByRole('group', { name: 'Ustaw miarkę, minuty' })
  const slider = () => sheet().getByRole('slider', { name: t('workout.ruler', { what: 'Czas' }) })

  it('starts at 30:00 without a last time, with ways to start elsewhere', async () => {
    inMinutes()
    render(<Tests clientId={id} />)
    await openNew()
    expect(slider()).toHaveAttribute('aria-valuenow', '30')
    expect(sheet().getByRole('slider', { name: t('workout.ruler', { what: 'Średnie tętno' }) })).toHaveAttribute('aria-valuenow', '140')
    expect(within(starts()!).getAllByRole('button').map((button) => button.getAttribute('aria-label'))).toEqual(['5 minut', '15 minut', '40 minut'])
    await press('15 minut')
    // A start is not a result.
    expect(slider()).toHaveAttribute('aria-valuenow', '15')
    expect(sheet().getByLabelText('Czas')).toHaveValue('')
    expect(starts()).not.toBeInTheDocument()
    expect(slider()).toHaveFocus()
    fireEvent.change(sheet().getByLabelText('Średnie tętno'), { target: { value: '150' } })
    await save()
    expect(backend.mutate).not.toHaveBeenCalled()
    fireEvent.keyDown(slider(), { key: 'ArrowRight' })
    await save()
    expect(backend.mutate).toHaveBeenCalledWith('tests:save', expect.objectContaining({ numbers: { time: 905, pulse: 150 } }))
  })

  it('starts at the last time, without them', async () => {
    inMinutes({ id: 'b', date: '2026-12-20', numbers: { time: 2590, pulse: 146 }, at: 2 })
    render(<Tests clientId={id} />)
    await openNew()
    expect(slider()).toHaveAttribute('aria-valuenow', '43.17')
    expect(sheet().getByLabelText('Czas')).toHaveValue('')
    expect(starts()).not.toBeInTheDocument()
  })

  it.each([
    { what: 'one with a time', numbers: { time: 2590, pulse: 146 } },
    { what: 'one from before the time was measured', numbers: { pulse: 146 } },
  ])('is corrected without them in $what', async ({ numbers }) => {
    inMinutes({ id: 'b', date: '2026-12-20', numbers, at: 2 })
    render(<Tests clientId={id} />)
    await userEvent.click(card().getByRole('button', { name: t('tests.earlier') }))
    await userEvent.click(within(sheet().getByRole('list')).getByRole('button'))
    expect(starts()).not.toBeInTheDocument()
  })
})

describe('its results', () => {
  it('are entered on rulers that rest at the last time, without a timer', async () => {
    render(<Tests clientId={id} />)
    await userEvent.click(card().getByRole('button', { name: t('tests.newResult') }))
    expect(sheet().queryByRole('button', { name: /^Uruchom stoper/ })).not.toBeInTheDocument()
    expect(sheet().getByRole('slider', { name: t('workout.ruler', { what: 'Dystans' }) })).toHaveAttribute('aria-valuenow', '85')
    fireEvent.change(sheet().getByLabelText('Dystans'), { target: { value: '100' } })
    fireEvent.change(sheet().getByLabelText('Czas'), { target: { value: '90' } })
    await save()
    expect(backend.mutate).toHaveBeenCalledWith('tests:save', expect.objectContaining({ test: 'k1', numbers: { distance: 100, time: 90 } }))
    expect(screen.getByText(/^Zapisano: 100 m, 90 s/)).toBeInTheDocument()
  })

  it('are kept in the form when the test is taken off meanwhile', async () => {
    const { rerender } = render(<Tests clientId={id} />)
    await userEvent.click(card().getByRole('button', { name: t('tests.newResult') }))
    fireEvent.change(sheet().getByLabelText('Dystans'), { target: { value: '100' } })
    fireEvent.change(sheet().getByLabelText('Czas'), { target: { value: '90' } })
    const taken = backend.test
    backend.test = null
    act(() => rerender(<Tests clientId={id} />))
    expect(sheet().getByText(t('tests.gone'))).toBeInTheDocument()
    expect(sheet().getByLabelText('Dystans')).toHaveValue(100)
    await save()
    expect(backend.mutate).not.toHaveBeenCalled()
    // It may come back while the form is open.
    backend.test = taken
    act(() => rerender(<Tests clientId={id} />))
    expect(sheet().queryByText(t('tests.gone'))).not.toBeInTheDocument()
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'TEST_NOT_FOUND' }))
    await save()
    expect(sheet().getByText(t('tests.gone'))).toBeInTheDocument()
    await save()
    expect(backend.mutate).toHaveBeenLastCalledWith('tests:save', expect.objectContaining({ numbers: { distance: 100, time: 90 } }))
  })

  it('stay open for a correction when the test is taken off, which it says', async () => {
    const { rerender } = render(<Tests clientId={id} />)
    await userEvent.click(card().getByRole('button', { name: t('tests.earlier') }))
    await userEvent.click(within(sheet().getByRole('list')).getAllByRole('button')[0]!)
    fireEvent.change(sheet().getByLabelText('Czas'), { target: { value: '73' } })
    backend.test = null
    setResults()
    act(() => rerender(<Tests clientId={id} />))
    expect(sheet().getByText(t('tests.gone'))).toBeInTheDocument()
    expect(sheet().getByLabelText('Czas')).toHaveValue(73)
    await userEvent.click(sheet().getByRole('button', { name: t('client.cancel') }))
    expect(sheet().getByText(t('tests.gone'))).toBeInTheDocument()
  })

  it('leave out what was unticked while the form was open', async () => {
    const { rerender } = render(<Tests clientId={id} />)
    await userEvent.click(card().getByRole('button', { name: t('tests.newResult') }))
    fireEvent.change(sheet().getByLabelText('Dystans'), { target: { value: '100' } })
    fireEvent.change(sheet().getByLabelText('Czas'), { target: { value: '90' } })
    backend.test = { ...WALK, measures: [{ what: 'distance', unit: 'm' }], isMine: false }
    act(() => rerender(<Tests clientId={id} />))
    await save()
    expect(backend.mutate).toHaveBeenCalledWith('tests:save', expect.objectContaining({ numbers: { distance: 100 } }))
  })

  it('stay the same when the unit changes while the form is open', async () => {
    const { rerender } = render(<Tests clientId={id} />)
    await userEvent.click(card().getByRole('button', { name: t('tests.newResult') }))
    const distance = sheet().getByLabelText('Dystans')
    const measureIn = (unit: string) => {
      backend.test = { ...WALK, measures: [{ what: 'distance', unit }, { what: 'time', unit: 's' }], isMine: false }
      act(() => rerender(<Tests clientId={id} />))
    }
    fireEvent.change(sheet().getByLabelText('Czas'), { target: { value: '90' } })
    fireEvent.change(distance, { target: { value: '85' } })
    distance.focus()
    measureIn('km')
    expect(distance).toHaveValue(0.085)
    expect(distance).toHaveFocus()
    expect(sheet().getByRole('slider', { name: t('workout.ruler', { what: 'Dystans' }) })).toHaveAttribute('aria-valuenow', '0.085')
    measureIn('m')
    expect(distance).toHaveValue(85)
    // One that was emptied stays empty.
    fireEvent.change(distance, { target: { value: '' } })
    measureIn('km')
    expect(distance).toHaveValue(null)
    fireEvent.change(distance, { target: { value: '0.12' } })
    await save()
    expect(backend.mutate).toHaveBeenCalledWith('tests:save', expect.objectContaining({ numbers: { distance: 120, time: 90 } }))
  })

  it('from before a change keep their numbers, and can get the new one', async () => {
    backend.test = { ...WALK, measures: [{ what: 'distance', unit: 'km' }, { what: 'weight' }], decides: { what: 'weight', isLessBetter: false }, isMine: false }
    render(<Tests clientId={id} />)
    // Nothing says whether it got better.
    expect(card().queryByText(t('report.worse'))).not.toBeInTheDocument()
    expect(card().getByText('0,085 km')).toBeInTheDocument()
    await userEvent.click(card().getByRole('button', { name: t('tests.earlier') }))
    expect(sheet().queryByRole('img', { name: /^Ciężar/ })).not.toBeInTheDocument()
    await userEvent.click(within(sheet().getByRole('list')).getAllByRole('button')[0]!)
    expect(sheet().getByLabelText('Dystans')).toHaveValue(0.085)
    expect(sheet().getByLabelText('Czas')).toHaveValue(72)
    expect(sheet().getByLabelText('Ciężar')).not.toBeRequired()
    // Within what the browser lets through, so the form can be sent.
    expect(sheet().getByLabelText<HTMLInputElement>('Dystans').validity.valid).toBe(true)
    fireEvent.change(sheet().getByLabelText('Czas'), { target: { value: '73' } })
    fireEvent.change(sheet().getByLabelText('Ciężar'), { target: { value: '56' } })
    fireEvent.change(sheet().getByLabelText('Ciężar'), { target: { value: '' } })
    await save()
    expect(backend.mutate).toHaveBeenLastCalledWith('tests:update', {
      id: 'b',
      numbers: { distance: 85, time: 73 },
      seen: { date: '2026-12-20', numbers: { distance: 85, time: 72 } },
    })
  })

  it('in minutes are corrected as minutes and seconds', async () => {
    backend.test = { ...SLED, name: 'Spacer farmera', measures: [{ what: 'time', unit: 'min' }], isMine: false }
    setResults({ id: 'b', date: '2026-12-20', numbers: { time: 454 }, at: 2 })
    const { rerender } = render(<Tests clientId={id} />)
    expect(card().getByText('7:34 min')).toBeInTheDocument()
    await userEvent.click(card().getByRole('button', { name: t('tests.earlier') }))
    await userEvent.click(within(sheet().getByRole('list')).getByRole('button'))
    const time = sheet().getByLabelText<HTMLInputElement>('Czas')
    expect(time).toHaveValue('7:34')
    // The same field when the coach changes the unit, and back.
    const measureIn = (unit: string) => {
      backend.test = { ...SLED, name: 'Spacer farmera', measures: [{ what: 'time', unit }], isMine: false }
      act(() => rerender(<Tests clientId={id} />))
    }
    measureIn('s')
    expect(time).toHaveValue(454)
    fireEvent.change(time, { target: { value: '455' } })
    measureIn('min')
    expect(time).toHaveValue('7:35')
    fireEvent.change(time, { target: { value: '7:6' } })
    const sent = backend.mutate.mock.calls.length
    await save()
    expect(backend.mutate).toHaveBeenCalledTimes(sent)
    fireEvent.change(time, { target: { value: '7.36' } })
    await save()
    expect(backend.mutate).toHaveBeenLastCalledWith('tests:update', expect.objectContaining({ numbers: { time: 456 } }))
  })
})
