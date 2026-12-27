import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { ConvexError } from 'convex/values'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../../../convex/_generated/dataModel'
import type { LiftId, Max } from '../../../convex/model/maxes'
import type { Maxes } from '../../lib/maxes'
import { drag, layOut } from '../../test/drag'
import { t } from '../../test/t'
import { ClientTests, Tests } from './Tests'

const backend = vi.hoisted(() => ({
  about: null as unknown,
  maxes: null as unknown,
  suggested: [] as unknown[],
  heaviest: [] as unknown[],
  library: [] as unknown[],
  mutate: vi.fn(),
}))
vi.mock('convex/react', async (original) => ({
  ...(await original<object>()),
  useQuery: (query: FunctionReference<'query'>, args: { id: string; date: string } | 'skip') => {
    if (args === 'skip') return undefined
    const name = getFunctionName(query)
    if (name === 'weights:about') return backend.about
    if (name === 'tests:latest') return NONE
    if (name === 'maxes:about') return backend.maxes
    if (name === 'maxes:suggested') return backend.suggested
    if (name === 'maxes:heaviest') return backend.heaviest
    if (name === 'library:list') return backend.library
    if (name === 'ownExercises:list' || name === 'favorites:list') return NONE
    throw new Error(name)
  },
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

beforeEach(() => {
  localStorage.clear()
  window.history.replaceState(null, '', '/clients/u2/tests')
  backend.about = { id, name: 'Marek Lis', firstName: 'Marek' }
  setMaxes({ exercises: [SQUAT, BENCH] })
  backend.suggested = [{ id: BENCH.id, name: BENCH.name }, { id: ROW.id, name: ROW.name }]
  backend.heaviest = []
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
})
