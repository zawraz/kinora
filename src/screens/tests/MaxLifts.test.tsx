import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { ConvexError } from 'convex/values'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../../../convex/_generated/dataModel'
import { MAX_LIFTS, type LiftId, type Max } from '../../../convex/model/maxes'
import type { Maxes } from '../../lib/maxes'
import { addDays } from '../../../convex/model/dates'
import { formatPastDay, today } from '../../lib/dates'
import { drag, layOut } from '../../test/drag'
import { setPhone } from '../../test/phone'
import { waitUntilArmed } from '../../test/armed'
import { t } from '../../test/t'
import { ClientTests, Tests } from './Tests'
import { HEADER } from '../../test/header'

type Entry = { id: string; date: string; maxes: Max[]; at: number }
const backend = vi.hoisted(() => ({
  about: null as unknown,
  maxes: null as unknown,
  suggested: [] as unknown[],
  heaviest: [] as unknown[],
  library: [] as unknown[],
  /** The results by their day. */
  days: {} as Record<string, unknown>,
  /** The newest first. */
  entries: [] as Entry[],
  mutate: vi.fn(),
}))
vi.mock('convex/react', async (original) => ({
  ...(await original<object>()),
  useQuery: (query: FunctionReference<'query'>, args: { id: string; date: string } | 'skip') => {
    if (args === 'skip') return undefined
    const name = getFunctionName(query)
    if (name in HEADER) return HEADER[name]
    if (name === 'weights:about') return backend.about
    if (name === 'tests:latest') return NONE
    if (name === 'maxes:about') return backend.maxes
    if (name === 'maxes:suggested') return backend.suggested
    if (name === 'maxes:heaviest') return backend.heaviest
    if (name === 'maxes:byId') return backend.entries.find(({ id }) => id === args.id) ?? null
    if (name === 'maxes:onDay') return backend.days[args.date] ?? null
    if (name === 'library:list') return backend.library
    if (name === 'ownExercises:list' || name === 'favorites:list') return NONE
    throw new Error(name)
  },
  usePaginatedQuery: () => ({ results: backend.entries, status: 'Exhausted', loadMore: vi.fn() }),
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))
const NONE: unknown[] = []

const id = 'u2' as Id<'users'>
const COACH = 'u1' as Id<'users'>
const lift = (key: string, name: string, more = {}) => ({ id: key as LiftId, name, bodyParts: ['quads' as const], ...more })
const SQUAT = lift('l1', 'Przysiad')
const BENCH = lift('l2', 'Wyciskanie')
const ROW = lift('l3', 'Wiosłowanie')
const max = (exercise: { id: LiftId }, kg: number): Max => ({ exercise: exercise.id, kg })
const setMaxes = (maxes: Partial<Maxes>) => {
  backend.maxes = { how: null, exercises: [], others: [], points: [], ...maxes }
}
const coachPage = () => <ClientTests clientId={id} userId={COACH} />
const clientPage = () => <Tests clientId={id} />
const card = () => within(screen.getByRole('region', { name: t('maxes.name') }))
const sheet = () => within(screen.getAllByRole('dialog').at(-1)!)
const press = (name: string | RegExp) => userEvent.click(sheet().getByRole('button', { name }))
const pencil = () => card().getByRole('button', { name: t('tests.changeFor', { name: 'Marek', test: t('maxes.name') }) })
const grips = () => sheet().queryAllByRole('button', { name: /^Przesuń/ }).map((grip) => grip.getAttribute('aria-label')!.replace('Przesuń: ', ''))
const save = () => press(t('client.save'))

/** For results of fixed days: a year later their dates would be shown with the year. */
const inDecember = () => {
  beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 28, 12) }))
  afterEach(() => void vi.useRealTimers())
}

beforeEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/clients/u2/tests')
  backend.about = { id, name: 'Marek Lis', firstName: 'Marek' }
  setMaxes({ exercises: [SQUAT, BENCH] })
  backend.suggested = [{ id: BENCH.id, name: BENCH.name }, { id: ROW.id, name: ROW.name }]
  backend.heaviest = []
  backend.days = {}
  backend.entries = []
  backend.library = [{ id: 'l9', name: 'Martwy ciąg', primary: ['glutes'], secondary: [], equipment: 'barbell', category: 'strength', level: 'beginner', mechanic: 'compound', force: 'pull' }]
  backend.mutate.mockReset().mockResolvedValue(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('the exercises for max lifts', () => {
  it('are chosen by the coach; until then the client has no such test', async () => {
    setMaxes({})
    const { rerender, unmount } = render(coachPage())
    expect(card().getByText(t('maxes.noneChosen'))).toBeInTheDocument()
    await userEvent.click(card().getByRole('button', { name: t('maxes.choose') }))
    await press(t('maxes.add', { name: 'Wiosłowanie' }))
    await press(t('maxes.add', { name: 'Wyciskanie' }))
    expect(grips()).toEqual(['Wiosłowanie', 'Wyciskanie'])
    await save()
    // The app's own words aren't stored, so that each person reads them in their language.
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('maxes:choose', {
      clientId: id,
      how: null,
      exercises: ['l3', 'l2'],
      seen: { how: null, exercises: [] },
    })
    setMaxes({ exercises: [ROW, BENCH] })
    rerender(coachPage())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(card().getAllByRole('term').map(({ textContent }) => textContent)).toEqual(['Wiosłowanie', 'Wyciskanie'])
    unmount()
    backend.maxes = null
    window.history.replaceState(null, '', '/tests')
    render(clientPage())
    expect(screen.queryByRole('region', { name: t('maxes.name') })).not.toBeInTheDocument()
  })

  it('come from the picker too, once each, and nothing goes to the plan', async () => {
    render(coachPage())
    await userEvent.click(pencil())
    for (let times = 0; times < 2; times++) {
      await press(t('client.addExercise'))
      await userEvent.click(await sheet().findByRole('button', { name: /^Martwy ciąg/ }))
      await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1))
    }
    expect(grips()).toEqual(['Przysiad', 'Wyciskanie', 'Martwy ciąg'])
    expect(backend.mutate).not.toHaveBeenCalled()
  })

  it('that are on the list already are said to be', async () => {
    render(coachPage())
    await userEvent.click(pencil())
    const already = t('maxes.already', { name: 'Martwy ciąg' })
    for (let times = 0; times < 2; times++) {
      expect(sheet().queryByText(already)).not.toBeInTheDocument()
      await press(t('client.addExercise'))
      await userEvent.click(await sheet().findByRole('button', { name: /^Martwy ciąg/ }))
      await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1))
    }
    // On the screen, and for a screen reader.
    const said = sheet().getAllByText(already)
    expect(said).toHaveLength(2)
    expect(said.filter((each) => each.getAttribute('role') === 'status')).toHaveLength(1)
    expect(grips()).toEqual(['Przysiad', 'Wyciskanie', 'Martwy ciąg'])
  })

  it('keep the focus when there is no room for more', async () => {
    const many = Array.from({ length: MAX_LIFTS - 1 }, (_, index) => lift(`m${index}`, `Ćwiczenie ${index}`))
    setMaxes({ exercises: many })
    render(coachPage())
    await userEvent.click(pencil())
    await press(t('maxes.add', { name: 'Wyciskanie' }))
    expect(grips()).toHaveLength(MAX_LIFTS)
    expect(sheet().getByText(t('maxes.tooMany', { max: MAX_LIFTS }))).toBeInTheDocument()
    expect(sheet().getByRole('button', { name: t('maxes.add', { name: 'Wiosłowanie' }) })).toHaveFocus()
    // Neither the rest of the plan nor the picker adds one more.
    await press(t('maxes.add', { name: 'Wiosłowanie' }))
    await press(t('client.addExercise'))
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    expect(grips()).toHaveLength(MAX_LIFTS)
    await press(t('maxes.takeOff', { name: 'Ćwiczenie 0' }))
    await press(t('maxes.add', { name: 'Wiosłowanie' }))
    // The last of the plan's is gone too.
    expect(sheet().getByRole('button', { name: t('client.addExercise') })).toHaveFocus()
  })

  it('are put in order with the grip, and taken off with the cross, which leaves the focus on the next one', async () => {
    setMaxes({ exercises: [SQUAT, BENCH, ROW] })
    render(coachPage())
    await userEvent.click(pencil())
    layOut(sheet().getAllByRole('button', { name: /^Przesuń/ }).map((grip) => grip.closest('li')!))
    const letGo = await drag(sheet().getByRole('button', { name: 'Przesuń: Przysiad' }), 60, 85)
    await letGo()
    expect(grips()).toEqual(['Wyciskanie', 'Przysiad', 'Wiosłowanie'])
    await press(t('maxes.takeOff', { name: 'Wyciskanie' }))
    expect(grips()).toEqual(['Przysiad', 'Wiosłowanie'])
    expect(sheet().getByRole('button', { name: t('maxes.takeOff', { name: 'Przysiad' }) })).toHaveFocus()
    // It is in the plan, so it can come straight back, at the end.
    await press(t('maxes.add', { name: 'Wyciskanie' }))
    expect(grips()).toEqual(['Przysiad', 'Wiosłowanie', 'Wyciskanie'])
    for (const name of ['Wyciskanie', 'Wiosłowanie', 'Przysiad']) await press(t('maxes.takeOff', { name }))
    expect(sheet().getByRole('button', { name: t('client.addExercise') })).toHaveFocus()
  })

  it('come with how to do it, which can’t be empty', async () => {
    render(coachPage())
    await userEvent.click(pencil())
    const how = sheet().getByLabelText(t('tests.how'))
    expect(how).toHaveValue(t('maxes.how'))
    fireEvent.change(how, { target: { value: '  ' } })
    fireEvent.submit(how.closest('form')!)
    expect(sheet().getByRole('alert')).toHaveTextContent(t('tests.howMissing'))
    fireEvent.change(how, { target: { value: 'Bez pasa.' } })
    await save()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('maxes:choose', expect.objectContaining({ how: 'Bez pasa.' }))
  })

  it('that changed elsewhere are said, and saved over only after a look', async () => {
    const { rerender } = render(coachPage())
    await userEvent.click(pencil())
    await press(t('maxes.takeOff', { name: 'Przysiad' }))
    setMaxes({ exercises: [ROW, SQUAT] })
    rerender(coachPage())
    expect(sheet().getByText(t('tests.changedMeanwhile'))).toBeInTheDocument()
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'TEST_CHANGED' }))
    await save()
    expect(sheet().getByText(t('tests.justChanged'))).toBeInTheDocument()
    await save()
    expect(backend.mutate).toHaveBeenLastCalledWith('maxes:choose', {
      clientId: id,
      how: null,
      exercises: ['l2'],
      seen: { how: null, exercises: ['l3', 'l1'] },
    })
  })
})

describe('the card', () => {
  inDecember()
  it('has the latest max of each, also from an older day, and nothing to change it for the client', () => {
    window.history.replaceState(null, '', '/tests')
    setMaxes({
      how: 'Bez pasa.',
      exercises: [SQUAT, BENCH, ROW],
      points: [
        { day: '2026-10-24', maxes: [max(SQUAT, 117.5), max(BENCH, 90)] },
        { day: '2026-12-19', maxes: [max(SQUAT, 122.5)] },
      ],
    })
    render(clientPage())
    expect(card().getByText('Bez pasa.')).toBeInTheDocument()
    expect(card().getAllByRole('definition').map(({ textContent }) => textContent)).toEqual(['122,5 kg', '90 kg', '–'])
    expect(card().queryByRole('button', { name: /zmień/ })).not.toBeInTheDocument()
  })

  it('says how many got better in the newest result, of those entered in it', async () => {
    const points = [
      { day: '2026-10-24', maxes: [max(SQUAT, 117.5), max(BENCH, 90)] },
      { day: '2026-11-24', maxes: [max(ROW, 70)] },
      { day: '2026-12-19', maxes: [max(SQUAT, 122.5), max(BENCH, 90), max(ROW, 65)] },
      { day: '2026-12-20', maxes: [max(lift('off', 'x'), 65)] },
    ]
    setMaxes({ exercises: [SQUAT, BENCH, ROW], points })
    const { unmount } = render(coachPage())
    // What is off the list doesn't count, nor does its day.
    expect(card().getByText(/^19 grudnia/)).toHaveTextContent('19 grudnia Lepiej 1 z 3 ćwiczeń')
    unmount()
    // The first time there is nothing to compare with.
    setMaxes({ exercises: [SQUAT, BENCH], points: points.slice(0, 1) })
    render(coachPage())
    expect(card().getByText(/^24 października/)).toHaveTextContent(/^24 października$/)
  })
})

describe('max lifts on a phone', () => {
  inDecember()
  beforeEach(setPhone)
  afterEach(() => vi.unstubAllGlobals())
  const header = () => within(card().getByRole('heading')).getByRole('button')

  it('say in the header how many got better, or the day, never the weights', () => {
    const points = [
      { day: '2026-10-24', maxes: [max(SQUAT, 117.5), max(BENCH, 90)] },
      { day: '2026-12-19', maxes: [max(SQUAT, 122.5), max(BENCH, 90)] },
    ]
    setMaxes({ exercises: [SQUAT, BENCH], points })
    const { unmount } = render(clientPage())
    expect(header()).toHaveAccessibleName('Maksy siłowe Lepiej w 1 z 2 ćwiczeń')
    unmount()
    setMaxes({ exercises: [SQUAT, BENCH], points: points.slice(0, 1) })
    const { unmount: leave } = render(clientPage())
    expect(header()).toHaveAccessibleName('Maksy siłowe 24 października')
    leave()
    setMaxes({ exercises: [SQUAT, BENCH] })
    render(clientPage())
    expect(header()).toHaveAccessibleName(`Maksy siłowe ${t('tests.none')}`)
    expect(card().getAllByText(t('tests.none'))).toHaveLength(1)
  })

  it('leave the focus on the pencil once the exercises are chosen, and stay open', async () => {
    setMaxes({})
    const { rerender } = render(coachPage())
    expect(header()).toHaveAccessibleName(`Maksy siłowe ${t('maxes.noExercises')}`)
    await userEvent.click(header())
    await userEvent.click(card().getByRole('button', { name: t('maxes.choose') }))
    await press(t('maxes.add', { name: 'Wiosłowanie' }))
    setMaxes({ exercises: [ROW] })
    rerender(coachPage())
    await userEvent.click(sheet().getByRole('button', { name: t('sheet.close') }))
    expect(header()).toHaveAttribute('aria-expanded', 'true')
    expect(pencil()).toHaveFocus()
  })
})

describe('max lifts on a phone, after entering them', () => {
  beforeEach(setPhone)
  afterEach(() => vi.unstubAllGlobals())

  it('are still open on the way back, and closed when the page is opened anew', async () => {
    const header = () => within(card().getByRole('heading')).getByRole('button')
    const { unmount } = render(coachPage())
    await userEvent.click(header())
    await userEvent.click(card().getByRole('button', { name: t('tests.newResult') }))
    expect(window.location.pathname).toBe('/clients/u2/tests/max')
    await userEvent.click(screen.getByRole('button', { name: t('client.back') }))
    await waitFor(() => expect(header()).toHaveAttribute('aria-expanded', 'true'))
    unmount()
    render(coachPage())
    expect(header()).toHaveAttribute('aria-expanded', 'false')
  })
})

describe('earlier max lifts', () => {
  inDecember()
  const OFF = lift('l5', 'Martwy ciąg')
  const entry = (id: string, date: string, maxes: Max[]): Entry => ({ id, date, maxes, at: Number(id) })
  const open = () => userEvent.click(card().getByRole('button', { name: t('tests.earlier') }))
  const field = (name: string) => sheet().getByLabelText(name)
  const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } })
  const setEntries = (...entries: Entry[]) => {
    backend.entries = entries
    setMaxes({ exercises: [SQUAT, BENCH], others: [OFF], points: entries.map(({ date, maxes }) => ({ day: date, maxes })).toReversed() })
  }
  beforeEach(() =>
    setEntries(
      entry('3', '2026-12-19', [max(SQUAT, 120)]),
      entry('2', '2026-11-20', [max(BENCH, 90), max(OFF, 150)]),
      entry('1', '2026-10-24', [max(SQUAT, 125), max(OFF, 140)]),
    ),
  )

  it('have a graph for each exercise, also off the list, with no point where it was skipped', async () => {
    render(coachPage())
    await open()
    expect(sheet().getAllByRole('heading', { level: 3 }).map(({ textContent }) => textContent)).toEqual([
      'Przysiad',
      'Wyciskanie',
      'Martwy ciąg',
      t('tests.earlier'),
    ])
    const box = (name: string) => within(sheet().getByRole('region', { name }))
    expect(box('Przysiad').getByRole('img')).toHaveAccessibleName(/od 24 października do 19 grudnia.*125 kg.*120 kg.*2/)
    expect(box('Przysiad').getByText('−5 kg')).toBeInTheDocument()
    expect(box('Martwy ciąg').getByText('+10 kg')).toBeInTheDocument()
    expect(box('Wyciskanie').getByRole('img')).toHaveAccessibleName(/20 listopada.*90 kg/)
    expect(box('Wyciskanie').queryByText(/^[+−]/)).not.toBeInTheDocument()
    expect(within(sheet().getByRole('list')).getAllByRole('button')[1]).toHaveTextContent('20 listopada 2 ćwiczenia')
  })

  it('are corrected there, also with what was forgotten, but not one that is off the list', async () => {
    render(coachPage())
    await open()
    await press(/^20 listopada/)
    expect(field('Martwy ciąg')).toHaveValue(150)
    type('Przysiad', '110')
    type('Martwy ciąg', '')
    await save()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('maxes:update', {
      id: '2',
      maxes: [max(SQUAT, 110), max(BENCH, 90)],
      seen: { date: '2026-11-20', maxes: [max(BENCH, 90), max(OFF, 150)] },
    })
    expect(screen.getAllByRole('dialog')).toHaveLength(1)
    await press(/^19 grudnia/)
    expect(sheet().queryByLabelText('Martwy ciąg')).not.toBeInTheDocument()
    type('Przysiad', '')
    await save()
    expect(sheet().getByRole('alert')).toHaveTextContent(t('maxes.nothingToSave'))
  })

  it('say when they change or go meanwhile, and are deleted after a second press', async () => {
    const { rerender } = render(coachPage())
    await open()
    await press(/^20 listopada/)
    type('Wyciskanie', '92.5')
    const [newest, , oldest] = backend.entries as [Entry, Entry, Entry]
    setEntries(newest, entry('2', '2026-11-20', [max(BENCH, 95), max(OFF, 155)]), oldest)
    rerender(coachPage())
    expect(sheet().getByRole('alert')).toHaveTextContent('Wyciskanie 95; Martwy ciąg 155 (kg)')
    expect(field('Wyciskanie')).toHaveValue(92.5)
    expect(field('Martwy ciąg')).toHaveValue(155)
    await press(t('measurements.remove'))
    expect(backend.mutate).not.toHaveBeenCalled()
    waitUntilArmed()
    await press(t('measurements.remove'))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('maxes:remove', { id: '2' })
  })
})

describe('entering max lifts', () => {
  const now = today()
  const ago = (days: number) => addDays(now, -days)
  const dayText = (day: string) => formatPastDay(day, now, 'pl')
  const tap = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }))
  const next = () => screen.getByRole('button', { name: t('report.next') })
  const skip = () => tap(t('sizes.skip'))
  const field = () => screen.getByRole<HTMLInputElement>('spinbutton')
  const type = (value: string) => fireEvent.change(field(), { target: { value } })
  const at = () => screen.getAllByRole('heading', { level: 2 }).map(({ textContent }) => textContent)
  const checked = () => screen.getAllByRole('listitem').map(({ textContent }) => textContent!.replaceAll(/\s+/g, ' ').trim())
  let whose = 0
  /** Another client each time, as what isn't saved is kept for each. */
  const enter = () => {
    const clientId = `enter${++whose}` as Id<'users'>
    window.history.replaceState(null, '', '/tests/max')
    return { clientId, page: () => <Tests clientId={clientId} /> }
  }
  beforeEach(() => {
    setMaxes({
      exercises: [SQUAT, BENCH, ROW, lift('l4', '', { missing: 'deleted' })],
      points: [
        { day: ago(60), maxes: [max(SQUAT, 110), max(BENCH, 90)] },
        { day: ago(20), maxes: [max(SQUAT, 117.5)] },
      ],
    })
    backend.heaviest = [max(ROW, 72.5)]
  })

  it('goes card by card, each ruler resting at the last max, and saves only what wasn’t skipped', async () => {
    const { clientId, page } = enter()
    window.history.replaceState(null, '', '/tests')
    render(page())
    await userEvent.click(card().getByRole('button', { name: t('tests.newResult') }))
    expect(window.location.pathname).toBe('/tests/max')
    expect(at()).toEqual(['Przysiad'])
    expect(screen.getByText(t('maxes.how'))).toBeInTheDocument()
    // Nothing is filled in, so that the last max is never saved again unseen.
    expect(field()).toHaveValue(null)
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '117.5')
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '–, ostatnio: 117.5')
    expect(next()).toBeDisabled()
    expect(screen.getByText(t('maxes.setOrSkip'))).toBeInTheDocument()
    expect(screen.getByText(/^Ostatnio/)).toHaveTextContent(`Ostatnio, ${dayText(ago(20))}: 117,5 kg`)
    screen.getByRole('slider').focus()
    await userEvent.keyboard('{ArrowRight}')
    await userEvent.click(next())
    // Its last max is in an older result.
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '90')
    await skip()
    // Never tested: it rests at the heaviest weight from trainings, which isn't a max until it is set.
    expect(at()).toEqual(['Wiosłowanie'])
    expect(field()).toHaveValue(null)
    expect(screen.getByRole('slider')).toHaveAttribute('aria-valuenow', '72.5')
    expect(next()).toBeDisabled()
    expect(screen.getByText(t('maxes.setOrSkip'))).toBeInTheDocument()
    type('80')
    await userEvent.click(next())
    // The deleted one has no card.
    expect(checked()).toEqual(['118 kg +0,5 kg Przysiad', 'Pominięte Wyciskanie', '80 kg Wiosłowanie'])
    await tap(t('client.save'))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('maxes:save', {
      clientId,
      date: now,
      maxes: [max(SQUAT, 118), max(ROW, 80)],
      seen: null,
    })
    await waitFor(() => expect(window.location.pathname).toBe('/tests'))
    expect(screen.getByText(t('sizes.saved', { date: dayText(now) }))).toHaveAttribute('role', 'status')
  })

  it.each([
    ['a tap on the ruler', () => userEvent.click(screen.getByRole('slider'))],
    ['Enter', () => userEvent.keyboard('{Enter}')],
    ['Space', () => userEvent.keyboard(' ')],
    ['typing it', async () => type('117.5')],
  ])('takes the same max as last time with %s, and keeps it on the way back', async (_, setIt) => {
    const { page } = enter()
    render(page())
    screen.getByRole('slider').focus()
    expect(next()).toBeDisabled()
    await setIt()
    expect(field()).toHaveValue(117.5)
    await userEvent.click(next())
    await skip()
    await skip()
    expect(checked()[0]).toBe('117,5 kg Przysiad')
    await tap(/Przysiad/)
    expect(field()).toHaveValue(117.5)
    await userEvent.click(next())
    await skip()
    await skip()
    await tap(t('client.save'))
    expect(backend.mutate).toHaveBeenCalledWith('maxes:save', expect.objectContaining({ maxes: [max(SQUAT, 117.5)] }))
  })

  it('compares with the max before the chosen day, and says what saving replaces', async () => {
    const { page } = enter()
    const there = { id: 'r1', maxes: [max(SQUAT, 110), max(BENCH, 90)] }
    backend.days = { [ago(60)]: there }
    render(page())
    type('112.5')
    await userEvent.click(next())
    await skip()
    await skip()
    expect(checked()[0]).toBe('112,5 kg −5 kg Przysiad')
    fireEvent.change(screen.getByLabelText(t('measurements.date')), { target: { value: ago(30) } })
    expect(checked()[0]).toBe('112,5 kg +2,5 kg Przysiad')
    fireEvent.change(screen.getByLabelText(t('measurements.date')), { target: { value: ago(60) } })
    // The first one there is.
    expect(checked()[0]).toBe('112,5 kg Przysiad')
    expect(screen.getByText(t('maxes.replaces', { maxes: 'Przysiad 110; Wyciskanie 90' }))).toBeInTheDocument()
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'EXERCISES_CHANGED' }))
    await tap(t('client.save'))
    expect(backend.mutate).toHaveBeenCalledWith('maxes:save', expect.objectContaining({ seen: there }))
    expect(screen.getByRole('alert')).toHaveTextContent(t('maxes.justChanged'))
  })

  it('doesn’t say that a number which can’t be a max was skipped, after going away and back', async () => {
    const { page } = enter()
    const { unmount } = render(page())
    type('100.3')
    unmount()
    render(page())
    expect(field()).toHaveValue(null)
    expect(next()).toBeDisabled()
    expect(screen.queryByText(t('sizes.skipped'))).not.toBeInTheDocument()
    expect(screen.getByText(t('maxes.setOrSkip'))).toBeInTheDocument()
  })

  it('has nothing to save when everything is skipped, and never brings an old max back', async () => {
    const { page } = enter()
    const { unmount } = render(page())
    for (let times = 0; times < 3; times++) await skip()
    expect(screen.getByText(t('sizes.allSkipped'))).toBeInTheDocument()
    expect(screen.getByRole('button', { name: t('client.save') })).toBeDisabled()
    await tap(/Przysiad/)
    expect(field()).toHaveValue(null)
    // Beside the name, and in the status for a screen reader.
    expect(screen.getAllByText(t('sizes.skipped'))).toHaveLength(2)
    type('100.3')
    expect(next()).toBeDisabled()
    type('120')
    // What was set is still there after leaving.
    unmount()
    render(page())
    expect(field()).toHaveValue(120)
  })

  it('goes on when the coach changes the list meanwhile, and leaves once there is nothing to enter', async () => {
    const { page } = enter()
    const { rerender } = render(page())
    type('118')
    await userEvent.click(next())
    expect(at()).toEqual(['Wyciskanie'])
    setMaxes({ exercises: [ROW, BENCH] })
    rerender(page())
    expect(at()).toEqual(['Wyciskanie'])
    type('95')
    await userEvent.click(next())
    // The squat was taken off, so it isn't sent.
    await tap(t('client.save'))
    expect(backend.mutate).toHaveBeenCalledWith('maxes:save', expect.objectContaining({ maxes: [max(BENCH, 95)] }))
    const other = enter()
    backend.maxes = null
    rerender(other.page())
    await waitFor(() => expect(window.location.pathname).toBe('/tests'))
  })
})
