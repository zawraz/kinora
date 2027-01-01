import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConvexError } from 'convex/values'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BODY_PARTS } from '../../../convex/model/bodyParts'
import { today } from '../../lib/dates'
import { waitUntilArmed } from '../../test/armed'
import { t } from '../../test/t'
import { Client } from './Client'

const backend = vi.hoisted(() => ({
  page: undefined as unknown,
  library: undefined as unknown,
  guide: undefined as unknown,
  own: [] as unknown[],
  ownInFull: undefined as unknown,
  favorites: [] as string[],
  comments: undefined as unknown,
  recordings: undefined as unknown,
  reviews: [] as unknown[],
  mutate: vi.fn(),
}))
vi.mock('convex/react', () => ({
  useQuery: (query: FunctionReference<'query'>, args: unknown) => {
    if (args === 'skip') return undefined
    const name = getFunctionName(query)
    if (name === 'library:list') return backend.library
    if (name === 'library:guide') return backend.guide
    if (name === 'ownExercises:list') return backend.own
    if (name === 'ownExercises:get') return backend.ownInFull
    if (name === 'favorites:list') return backend.favorites
    if (name === 'reviews:queue') return backend.reviews
    if (name === 'recordings:ofExercise') return backend.recordings
    if (name === 'coachings:clients') return [{ id: 'u2', name: 'Marek' }, { id: 'u3', name: 'Ewa' }]
    return name === 'comments:list' ? backend.comments : backend.page
  },
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) =>
    backend.mutate(getFunctionName(mutation), args),
}))

const EXERCISE = { sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts: ['hamstrings'] }
const RDL = {
  ...EXERCISE,
  id: 'e1',
  name: 'RDL',
  results: [
    { id: 'r1', date: '2026-01-05', sets: [{ amount: 8, kg: 50 }] },
    { id: 'r2', date: today(), sets: [{ amount: 8, kg: 80 }, { amount: 6, kg: 80 }] },
  ],
}
const SPLIT_SQUAT = { ...EXERCISE, id: 'e2', name: 'Split squat', bodyParts: ['quads'], results: [] }

const showPage = (trainings: unknown[] = [{ id: 't1', name: 'Trening A', color: 'a', exercises: [RDL, SPLIT_SQUAT] }]) => {
  backend.page = {
    id: 'u2',
    name: 'Marek',
    viewer: 'coach',
    cycle: { kind: 'simple', repeats: 2 },
    steps: ['2026-01-05', null].map((finishedOn, index) => ({
      key: String(index + 1),
      finishedOn,
      trainings: trainings.length,
    })),
    current: '2',
    draft: null,
    next: null,
    unsaved: null,
    hasLostChanges: false,
    shown: '2',
    trainings,
    week: { sets: 2, bodyParts: BODY_PARTS.map((part) => ({ part, sets: part === 'hamstrings' ? 2 : 0 })) },
  }
  return render(<Client id="u2" />)
}

/** The same for a coach who has changed the plan and not saved it. */
const showUnsaved = (more: object = {}) => {
  showPage()
  cleanup()
  Object.assign(backend.page as object, {
    unsaved: {
      at: Date.now(),
      changes: [
        { kind: 'changed', what: 'exercise', name: 'RDL' },
        { kind: 'removed', what: 'exercise', name: 'Split squat' },
        { kind: 'added', what: 'training', name: 'Nowy' },
      ],
    },
    trainings: [
      { id: 't1', name: 'Trening A', color: 'a', exercises: [{ ...RDL, mark: 'changed' }, { ...SPLIT_SQUAT, mark: 'removed' }] },
      { id: 't2', name: 'Nowy', color: 'b', mark: 'added', exercises: [{ ...SPLIT_SQUAT, id: 'e3', name: 'Dipy', mark: 'added' }] },
      { id: 't3', name: 'Stary', color: 'c', mark: 'removed', exercises: [{ ...SPLIT_SQUAT, id: 'e4', name: 'Plank' }] },
    ],
    ...more,
  })
  return render(<Client id="u2" />)
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const sheet = () => within(screen.getByRole('dialog'))
/** Enters a long text at once: letter by letter takes long, in a form this big, and proves no more. */
const paste = async (field: HTMLElement, text: string) => {
  await userEvent.click(field)
  await userEvent.paste(text)
}

const BENCH_PRESS = {
  id: 'l1',
  name: 'Bench Press',
  primary: ['chest'],
  secondary: ['triceps'],
  equipment: 'barbell',
  mechanic: 'compound',
  force: 'push',
  level: 'beginner',
  category: 'strength',
}

const { id: _, ...BENCH_TRAITS } = BENCH_PRESS
const OWN = { ...BENCH_PRESS, id: 'o1', name: 'Landmine press', primary: ['shoulders'] }
const OWN_IN_FULL = {
  ...BENCH_TRAITS,
  name: 'Landmine press',
  primary: ['shoulders'],
  instructions: ['Stań prosto.'],
  images: ['https://example.test/own.jpg'],
  videos: ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://www.tiktok.com/@a/video/7106594312292453675'],
}

beforeEach(() => {
  backend.own = [OWN]
  backend.ownInFull = OWN_IN_FULL
  backend.favorites = []
  backend.library = [BENCH_PRESS, { ...BENCH_PRESS, id: 'l2', name: 'Plank', primary: ['abs'], equipment: 'body only' }]
  backend.comments = []
  backend.recordings = { clientName: 'Marek', recordings: [], places: null, isGone: false, isInPlan: true, elsewhere: [] }
  backend.reviews = []
  backend.guide = { instructions: ['Lie down.', 'Push.'], images: ['https://example.test/0.jpg', 'https://example.test/1.jpg'] }
  backend.mutate.mockReset().mockResolvedValue(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})

describe('a client’s page', () => {
  it('shows the week on the body map, and where the missing parts will come from', () => {
    showPage()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Marek')
    expect(screen.getByRole('img', { name: /Dwugłowe uda: 2$/ })).toBeInTheDocument()
    expect(screen.getByText('1 z 17')).toBeInTheDocument()
    const quads = screen.getByText(t('bodyParts.quads'))
    expect(quads.closest('div')).toHaveTextContent('Trening A')
    expect(screen.getByText(t('bodyParts.traps')).closest('div')).toHaveTextContent(t('client.notInPlan'))
  })

  it('leads to a review from beside the name only while one waits for this client', async () => {
    showPage()
    expect(screen.queryByRole('button', { name: t('home.actions.review') })).not.toBeInTheDocument()
    cleanup()
    backend.reviews = [{ clientId: 'u3', name: 'Ewa' }]
    showPage()
    expect(screen.queryByRole('button', { name: t('home.actions.review') })).not.toBeInTheDocument()
    cleanup()
    backend.reviews = [{ clientId: 'u2', name: 'Marek' }]
    // Also when the plan has nothing left to change or copy.
    showPage([])
    await userEvent.click(button(t('home.actions.review')))
    expect(window.location.pathname).toBe('/clients/u2/review')
  })

  it('has the changing and the copying of the plan beside the name, on a phone too', () => {
    window.matchMedia = (() => ({
      matches: true, addEventListener: () => {}, removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia
    try {
      showPage()
      const header = screen.getByRole('heading', { level: 1, name: 'Marek' }).parentElement!.parentElement!
      for (const name of [t('client.editPlan'), t('plans.copy')]) expect(header).toContainElement(button(name))
    } finally {
      delete (window as { matchMedia?: unknown }).matchMedia
    }
  })

  it('says when the person is not a client of this coach', () => {
    backend.page = null
    render(<Client id="nope" />)
    expect(screen.getByText(t('client.notFound'))).toBeInTheDocument()
  })

  it('previews the graph under the mouse, and opens it in detail on a click', async () => {
    showPage()
    const row = button(/^RDL/)
    expect(row).toHaveTextContent('z 50 na 80 kg')
    fireEvent.pointerEnter(row, { pointerType: 'mouse' })
    expect(screen.getAllByText('z 50 na 80 kg')).toHaveLength(2)
    fireEvent.pointerLeave(row)
    expect(screen.getAllByText('z 50 na 80 kg')).toHaveLength(1)

    await userEvent.click(row)
    expect(sheet().getByRole('img', { name: 'Ciężar: z 50 na 80 kg' })).toBeInTheDocument()
    expect(sheet().getByRole('button', { name: /8, 6\s*Ciężar:\s*80 kg/ })).toBeInTheDocument()
    await userEvent.click(sheet().getByRole('button', { name: t('client.quantities.reps') }))
    expect(sheet().getByRole('img', { name: 'Powtórzenia: 8' })).toBeInTheDocument()
    await userEvent.click(sheet().getByRole('button', { name: t('sheet.close') }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('changing it', () => {
  it('sets how many times the trainings are repeated', async () => {
    showPage()
    expect(screen.getByText('Cykl 2 z 2')).toBeInTheDocument()
    await userEvent.click(button(t('client.editPlan')))
    await userEvent.clear(sheet().getByLabelText(t('cycle.repeats')))
    await userEvent.type(sheet().getByLabelText(t('cycle.repeats')), '4')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('programs:setCycle', {
      plan: { clientId: 'u2' },
      cycle: { kind: 'simple', repeats: 4 },
    })
  })
  it('keeps what the client has begun of a periodized plan', async () => {
    showPage()
    const block = (name: string, ...keys: string[]) => ({
      name,
      goal: '',
      microcycles: keys.map((key) => ({ key, isLighter: false })),
    })
    backend.page = {
      ...(backend.page as object),
      cycle: { kind: 'periodized', mesocycles: [block('A', '1'), block('B', '2', '3'), block('C', '4')] },
      steps: ['2026-01-05', '2026-01-12', null, null].map((finishedOn, index) => ({
        key: String(index + 1),
        finishedOn,
        trainings: 1,
      })),
      current: '3',
      shown: '3',
    }
    cleanup()
    render(<Client id="u2" />)
    expect(screen.getByText('Tydzień 3 z 4, B')).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: t('cycle.shownWeek') })).toHaveDisplayValue(`${t('cycle.weekNumber', { number: 3 })}, ${t('cycle.now')}, B`)
    await userEvent.click(button(t('client.editPlan')))
    expect(screen.queryByRole('group', { name: t('cycle.kind') })).not.toBeInTheDocument()
    const weeks = (number: number) =>
      within(sheet().getByRole('group', { name: `Mezocykl ${number}` })).getByLabelText(t('cycle.weekCount'))
    expect(weeks(1)).toHaveAttribute('max', '1')
    expect(weeks(2)).toHaveAttribute('min', '1')
    expect(sheet().queryByRole('button', { name: 'Usuń mezocykl 2' })).not.toBeInTheDocument()
    await userEvent.click(button('Usuń mezocykl 3'))
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('programs:setCycle', {
      plan: { clientId: 'u2' },
      cycle: { kind: 'periodized', mesocycles: [block('A', '1'), block('B', '2', '3')] },
    })
  })
  it('adds a result, starting from the latest one', async () => {
    showPage()
    await userEvent.click(button(/^RDL/))
    await userEvent.click(button(t('client.addResult')))
    const second = sheet().getByRole('group', { name: 'Seria 2' })
    await userEvent.clear(within(second).getByLabelText('Powtórzenia'))
    await userEvent.type(within(second).getByLabelText('Powtórzenia'), '7')
    await userEvent.click(button(t('client.addSet')))
    await userEvent.clear(within(sheet().getByRole('group', { name: 'Seria 3' })).getByLabelText('Ciężar, kg'))
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('results:create', {
      exerciseId: 'e1',
      date: today(),
      sets: [{ amount: 8, kg: 80, rir: null }, { amount: 7, kg: 80, rir: null }, { amount: 7, kg: null, rir: null }],
    })
    // Back to the graph.
    expect(button(t('client.addResult'))).toBeInTheDocument()
  })

  it('changes an old result, and deletes it only after asking', async () => {
    showPage()
    await userEvent.click(button(/^RDL/))
    await userEvent.click(button(/5 stycznia 2026/))
    await userEvent.click(button(t('client.removeResult')))
    expect(screen.getByText(t('client.removeResultWarning'))).toBeInTheDocument()
    expect(backend.mutate).not.toHaveBeenCalled()
    waitUntilArmed()
    await userEvent.click(button(t('client.removeResult')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('results:remove', { id: 'r1' })
  })

  it('adds a tapped exercise from the library to the plan at once, then asks for its sets and reps', async () => {
    showPage()
    backend.mutate.mockResolvedValue('e9')
    await userEvent.click(button(t('client.addExercise')))
    expect(sheet().getByText('Znalezione: 3')).toBeInTheDocument()
    await userEvent.selectOptions(sheet().getByLabelText('Sprzęt'), 'Sztanga')
    expect(sheet().queryByRole('button', { name: /^Plank/ })).not.toBeInTheDocument()
    await userEvent.click(button(/^Bench Press/))
    const fields = {
      name: 'Bench Press',
      sets: 3,
      measure: 'reps',
      target: '',
      weight: '',
      note: '',
      rir: null,
      load: 'kg',
      level: '',
      rest: null,
      bodyParts: ['chest', 'triceps'],
      libraryId: 'l1',
    }
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('exercises:create', { trainingId: 't1', fields })
    expect(sheet().getByRole('heading', { level: 2, name: 'Bench Press' })).toBeInTheDocument()
    expect(sheet().getByText(t('client.added'))).toHaveAttribute('role', 'status')
    await userEvent.click(button(t('library.howTo')))
    expect(sheet().getByText('Lie down.')).toBeInTheDocument()
    await userEvent.click(button(t('library.howTo')))
    await userEvent.type(sheet().getByLabelText(t('client.target')), '8–10')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('exercises:update', { id: 'e9', fields: { ...fields, target: '8–10' } })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('takes the exercise just added out again', async () => {
    showPage()
    backend.mutate.mockResolvedValue('e9')
    await userEvent.click(button(t('client.addExercise')))
    await userEvent.click(button(/^Bench Press/))
    await userEvent.click(button(t('client.removeExercise')))
    waitUntilArmed()
    await userEvent.click(button(t('client.removeExercise')))
    expect(backend.mutate).toHaveBeenLastCalledWith('exercises:remove', { id: 'e9' })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('adds an exercise once when it is tapped twice, and stays at the same search when that fails', async () => {
    showPage()
    let refuse = (_: Error) => {}
    backend.mutate.mockReturnValueOnce(new Promise((_, reject) => (refuse = reject)))
    await userEvent.click(button(t('client.addExercise')))
    await userEvent.type(sheet().getByLabelText(t('library.search')), 'bench')
    await userEvent.dblClick(button(/^Bench Press/))
    expect(backend.mutate).toHaveBeenCalledTimes(1)
    await act(async () => refuse(new Error('offline')))
    expect(await screen.findByRole('alert')).toHaveTextContent(t('client.failed'))
    expect(sheet().getByLabelText(t('library.search'))).toHaveValue('bench')
  })

  it('adds an exercise once for two taps in the same moment', async () => {
    showPage()
    let finish = (_: string) => {}
    backend.mutate.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    await userEvent.click(button(t('client.addExercise')))
    const row = button(/^Bench Press/)
    act(() => {
      row.click()
      row.click()
    })
    expect(backend.mutate).toHaveBeenCalledTimes(1)
    await act(async () => finish('e9'))
    expect(backend.mutate).toHaveBeenCalledTimes(1)
  })

  it('says which exercise is being added, and offers nothing else meanwhile', async () => {
    showPage()
    let finish = (_: string) => {}
    backend.mutate.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    await userEvent.click(button(t('client.addExercise')))
    // The same element says it all, or a screen reader would miss it.
    const status = sheet().getAllByRole('status')[0]!
    expect(status).toBeEmptyDOMElement()
    await userEvent.click(button(/^Bench Press/))
    expect(status).toHaveTextContent('Dodaję: Bench Press')
    expect(sheet().getAllByText('Dodaję: Bench Press…')).toHaveLength(2)
    for (const name of [/^Bench Press/, /^Plank/, 'Zmień: Landmine press', t('own.add')]) {
      expect(button(name)).toHaveAttribute('aria-disabled', 'true')
      await userEvent.click(button(name))
    }
    expect(sheet().getByLabelText(t('library.search'))).toBeInTheDocument()
    expect(backend.mutate).toHaveBeenCalledTimes(1)
    await act(async () => finish('e9'))
    expect(status).toHaveTextContent(t('client.added'))
    expect(status).toBeInTheDocument()
    // It is in the plan already, so there is nothing to cancel or to go back to.
    expect(sheet().queryByRole('button', { name: t('client.cancel') })).not.toBeInTheDocument()
    expect(sheet().queryByRole('button', { name: t('sheet.back') })).not.toBeInTheDocument()
    await userEvent.click(button(t('sheet.close')))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('goes on adding after the sheet is closed, and says so where the next one would be added', async () => {
    showPage()
    const answers: { resolve: (id: string) => void; reject: (error: Error) => void }[] = []
    backend.mutate.mockImplementation(() => new Promise((resolve, reject) => answers.push({ resolve, reject })))
    const addAndClose = async () => {
      await userEvent.click(button(t('client.addExercise')))
      await userEvent.click(button(/^Bench Press/))
      await userEvent.click(button(t('sheet.close')))
    }
    await addAndClose()
    const waiting = button('Dodaję: Bench Press…')
    expect(waiting).toHaveAttribute('aria-disabled', 'true')
    // Not lost with the sheet, for those who use a keyboard.
    expect(waiting).toHaveFocus()
    await userEvent.click(waiting)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('client.addExercise') })).not.toBeInTheDocument()
    await act(async () => answers[0]!.resolve('e9'))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(button(t('client.addExercise'))).toHaveAttribute('aria-disabled', 'false')

    await addAndClose()
    await act(async () => answers[1]!.reject(new Error('refused')))
    expect(screen.getByRole('alert')).toHaveTextContent('Bench Press')
    await userEvent.click(button(t('client.addExercise')))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows how to do an exercise from the library, without the pictures that don’t load', async () => {
    showPage([{ id: 't1', name: 'A', color: 'a', exercises: [{ ...SPLIT_SQUAT, libraryId: 'l1' }, RDL] }])
    await userEvent.click(button(/^Split squat/))
    expect(sheet().queryByRole('heading', { name: t('library.howTo') })).not.toBeInTheDocument()
    await userEvent.click(button(t('library.howTo')))
    expect(sheet().getByRole('heading', { name: t('library.howTo') })).toBeInTheDocument()
    // The body parts it works come first.
    expect(sheet().getAllByRole('img')[0]).toHaveAccessibleName(`Partie ciała: ${t('bodyParts.quads')}`)
    expect(sheet().getAllByRole('img')).toHaveLength(3)
    fireEvent.error(sheet().getAllByRole('img')[1]!)
    expect(sheet().getAllByRole('img')).toHaveLength(2)
    await userEvent.click(button(t('sheet.close')))
    await userEvent.click(button(/^RDL/))
    expect(sheet().queryByRole('button', { name: t('library.howTo') })).not.toBeInTheDocument()
  })

  it('keeps what was typed while showing how to do it', async () => {
    showPage()
    await userEvent.click(button(t('client.addExercise')))
    await userEvent.click(button(/^Bench Press/))
    const note = () => sheet().getByLabelText(t('client.note'))
    await userEvent.type(note(), 'Slowly.')
    await userEvent.click(button(t('library.howTo')))
    expect(button(t('library.howTo'))).toHaveAttribute('aria-pressed', 'true')
    expect(note()).not.toBeVisible()
    await userEvent.click(sheet().getByRole('button', { name: t('sheet.back') }))
    expect(note()).toBeVisible()
    expect(note()).toHaveValue('Slowly.')
    expect(button(t('library.howTo'))).toHaveFocus()
    expect(sheet().queryByRole('heading', { name: t('library.howTo') })).not.toBeInTheDocument()
  })

  it('keeps a target for each measure, with its icon', async () => {
    showPage()
    await userEvent.click(button(/^Split squat/))
    await userEvent.click(button(t('client.changeExercise')))
    const target = () => sheet().getByLabelText(t('client.target'))
    const icon = () => sheet().getByText(t('client.target')).parentElement!.querySelector('svg')!
    const count = (measure: 'reps' | 'seconds') =>
      userEvent.click(sheet().getByRole('radio', { name: t(`client.quantities.${measure}`) }))
    expect(icon()).toHaveClass('lucide-repeat')
    expect(target()).toHaveValue('6–8')
    await count('seconds')
    expect(icon()).toHaveClass('lucide-timer')
    expect(target()).toHaveValue('')
    await count('reps')
    expect(target()).toHaveValue('6–8')
  })

  it('has no name or body parts to change in a plan, only a picture of them behind the question mark', async () => {
    showPage()
    await userEvent.click(button(/^Split squat/))
    await userEvent.click(button(t('client.changeExercise')))
    expect(sheet().getByRole('heading', { level: 2, name: 'Split squat' })).toBeInTheDocument()
    expect(sheet().queryByLabelText(t('client.exerciseName'))).not.toBeInTheDocument()
    expect(sheet().queryByRole('button', { name: t('bodyParts.quads') })).not.toBeInTheDocument()
    expect(sheet().queryByRole('img')).not.toBeInTheDocument()
    await userEvent.click(button(t('client.bodyParts')))
    expect(sheet().getByRole('img', { name: `Partie ciała: ${t('bodyParts.quads')}` })).toBeInTheDocument()
  })

  it('has nothing to type an exercise for one training with, but still changes one typed before', async () => {
    showPage()
    await userEvent.click(button(t('client.addExercise')))
    expect(sheet().queryByRole('button', { name: /tylko do tego treningu/ })).not.toBeInTheDocument()
    await userEvent.click(button(t('sheet.close')))
    // RDL is in no library: its name and body parts go back as they were.
    await userEvent.click(button(/^RDL/))
    await userEvent.click(button(t('client.changeExercise')))
    backend.mutate.mockRejectedValueOnce(new Error('offline'))
    await userEvent.type(sheet().getByLabelText(t('client.note')), 'Powoli')
    await userEvent.click(button(t('client.save')))
    expect(await screen.findByRole('alert')).toHaveTextContent(t('client.failed'))
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('exercises:update', {
      id: 'e1',
      fields: { name: 'RDL', sets: 3, measure: 'reps', target: '6–8', weight: '', note: 'Powoli', rir: null, load: 'kg', level: '', rest: null, bodyParts: ['hamstrings'] },
    })
  })

  it('changes and removes an exercise', async () => {
    showPage()
    await userEvent.click(button(/^Split squat/))
    expect(sheet().getByText(t('client.noResultsYet'))).toBeInTheDocument()
    await userEvent.click(button(t('client.changeExercise')))
    await userEvent.click(sheet().getByRole('radio', { name: 'Sekundy' }))
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith(
      'exercises:update',
      expect.objectContaining({ id: 'e2', fields: expect.objectContaining({ measure: 'seconds', bodyParts: ['quads'] }) }),
    )
    await userEvent.click(button(t('client.changeExercise')))
    await userEvent.click(button(t('client.removeExercise')))
    waitUntilArmed()
    await userEvent.click(button(t('client.removeExercise')))
    expect(backend.mutate).toHaveBeenLastCalledWith('exercises:remove', { id: 'e2' })
  })

  it('asks for a resistance or for nothing in place of the kilograms, and for a rest', async () => {
    showPage()
    await userEvent.click(button(/^Split squat/))
    await userEvent.click(button(t('client.changeExercise')))
    const load = (name: 'none' | 'kg' | 'level') => sheet().getByRole('radio', { name: t(`client.loads.${name}`) })
    expect(load('kg')).toBeChecked()
    await userEvent.type(sheet().getByLabelText(t('client.weightTarget')), '20')
    await userEvent.click(load('none'))
    expect(sheet().queryByLabelText(t('client.weightTarget'))).not.toBeInTheDocument()
    await userEvent.click(load('level'))
    await userEvent.type(sheet().getByRole('textbox', { name: t('client.loads.level') }), '5–7')
    await userEvent.type(sheet().getByLabelText(new RegExp(t('workout.rest'))), '90')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith(
      'exercises:update',
      expect.objectContaining({ fields: expect.objectContaining({ load: 'level', level: '5–7', weight: '20', rest: 90 }) }),
    )
  })

  it('adds the first training', async () => {
    showPage([])
    expect(screen.getByText(t('client.noTrainings'))).toBeInTheDocument()
    await userEvent.click(button(t('client.addTraining')))
    await userEvent.type(screen.getByLabelText(t('client.trainingName')), 'Trening A{Enter}')
    expect(backend.mutate).toHaveBeenLastCalledWith('trainings:create', {
      plan: { clientId: 'u2' },
      name: 'Trening A',
      step: '2',
    })
  })

  it('renames a training', async () => {
    showPage()
    await userEvent.click(button('Zmień trening: Trening A'))
    await userEvent.type(screen.getByLabelText(t('client.trainingName')), ' i nogi{Enter}')
    expect(backend.mutate).toHaveBeenLastCalledWith('trainings:rename', { id: 't1', name: 'Trening A i nogi' })
  })
})

describe('effort', () => {
  const target = { rir: { min: 1, max: 2 } }
  const rate = (rirs: (number | undefined)[]) => rirs.map((rir) => ({ amount: 8, kg: 80, ...(rir !== undefined && { rir }) }))
  const sent = (rirs: (number | null)[]) => rirs.map((rir) => ({ amount: 8, kg: 80, rir }))
  const RATED = {
    ...RDL,
    ...target,
    weight: '60–70',
    results: [
      { id: 'r0', date: '2026-01-02', sets: rate([undefined, undefined]) },
      { id: 'r1', date: '2026-01-05', sets: rate([2, 1.5, undefined]) },
      { id: 'r2', date: '2026-01-08', sets: rate([3, 2, 0]) },
    ],
  }
  const show = (exercise: object, scale: 'rir' | 'rpe' = 'rir') => {
    const shown = showPage([{ id: 't1', name: 'Trening A', color: 'a', exercises: [exercise] }])
    Object.assign(backend.page as object, { effortScale: scale })
    shown.rerender(<Client id="u2" />)
    return shown
  }
  const openForm = async () => {
    await userEvent.click(button(/^RDL/))
    await userEvent.click(button(t('client.changeExercise')))
  }
  const RIR = 'RIR'
  const RPE = 'RPE'
  const saved = () => (backend.mutate.mock.lastCall![1] as { fields: { rir?: unknown; measure: string } }).fields

  it('is shown to the coach with the target and each result, saying where it was missed', async () => {
    show(RATED)
    await userEvent.click(button(/^RDL/))
    expect(sheet().getByText('RIR 1–2').closest('p')).toHaveTextContent('3 × 6–8Ciężar: 60–70 kgRIR 1–2')
    expect(button(/8 stycznia 2026/)).toHaveTextContent('RIR 3, 2, 0poniżej celu')
    expect(button(/5 stycznia 2026/)).toHaveTextContent('RIR 2, 1,5, –')
    expect(button(/5 stycznia 2026/)).not.toHaveTextContent('celu')
    expect(button(/2 stycznia 2026/)).not.toHaveTextContent('RIR')
  })

  it('is above the target in RPE', async () => {
    show(RATED, 'rpe')
    await userEvent.click(button(/^RDL/))
    expect(sheet().getByText('RPE 8–9')).toBeInTheDocument()
    expect(button(/8 stycznia 2026/)).toHaveTextContent('RPE 7, 8, 10powyżej celu')
  })

  it('has no target in reps left when time is counted, but keeps the ratings', async () => {
    show({ ...RATED, measure: 'seconds' })
    await userEvent.click(button(/^RDL/))
    expect(sheet().queryByText('RIR 1–2')).not.toBeInTheDocument()
    expect(button(/8 stycznia 2026/)).toHaveTextContent('RIR 3, 2, 0')
    expect(button(/8 stycznia 2026/)).not.toHaveTextContent('celu')
  })

  it('has a target in the coach’s scale, checked and taken away in the exercise’s form', async () => {
    show(RATED, 'rpe')
    await openForm()
    const field = sheet().getByLabelText(RPE)
    expect(field).toHaveValue('8–9')
    await userEvent.clear(field)
    await userEvent.type(field, '3')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).not.toHaveBeenCalled()
    expect(field).toHaveAccessibleDescription(t('effort.invalid.rpe'))
    await userEvent.clear(field)
    await userEvent.type(field, '7-8,5')
    expect(field).not.toHaveAccessibleDescription()
    await userEvent.click(button(t('client.save')))
    expect(saved().rir).toEqual({ min: 1.5, max: 3 })
    await userEvent.click(button(t('client.changeExercise')))
    await userEvent.clear(sheet().getByLabelText(RPE))
    await userEvent.click(button(t('client.save')))
    expect(saved().rir).toBeNull()
  })

  it('keeps the target while time is counted, where reps left can’t be entered', async () => {
    show(RATED)
    await openForm()
    await userEvent.click(sheet().getByRole('radio', { name: t('client.quantities.seconds') }))
    expect(sheet().queryByLabelText(RIR)).not.toBeInTheDocument()
    await userEvent.click(button(t('client.save')))
    expect(saved()).toMatchObject({ measure: 'seconds', rir: target.rir })
  })

  it('turns a target being written into the new scale', async () => {
    const { rerender } = show(RATED)
    await openForm()
    await userEvent.clear(sheet().getByLabelText(RIR))
    await userEvent.type(sheet().getByLabelText(RIR), '0–1')
    Object.assign(backend.page as object, { effortScale: 'rpe' })
    rerender(<Client id="u2" />)
    expect(sheet().getByLabelText(RPE)).toHaveValue('9–10')
    await userEvent.click(button(t('client.save')))
    expect(saved().rir).toEqual({ min: 0, max: 1 })
  })

  it('is corrected with an old result, and never copied to a new one', async () => {
    show(RATED)
    const rating = (set: number) => within(sheet().getByRole('group', { name: `Seria ${set}` })).getByLabelText(RIR)
    await userEvent.click(button(/^RDL/))
    await userEvent.click(button(/5 stycznia 2026/))
    expect(rating(1)).toHaveDisplayValue('2')
    expect(rating(2)).toHaveDisplayValue('1,5')
    expect(rating(3)).toHaveDisplayValue('–')
    await userEvent.selectOptions(rating(1), '–')
    await userEvent.selectOptions(rating(3), '5+')
    await userEvent.click(button(t('client.addSet')))
    expect(rating(4)).toHaveDisplayValue('–')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('results:update', {
      id: 'r1', date: '2026-01-05', sets: sent([null, 1.5, 5, null]),
    })
    await userEvent.click(button(t('client.addResult')))
    for (const set of [1, 2, 3]) expect(rating(set)).toHaveDisplayValue('–')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('results:create', {
      exerciseId: 'e1', date: today(), sets: sent([null, null, null]),
    })
  })

  it('stays in a result whose exercise counts time, though reps left are not asked for', async () => {
    show({ ...RATED, measure: 'seconds' })
    await userEvent.click(button(/^RDL/))
    await userEvent.click(button(/8 stycznia 2026/))
    expect(sheet().queryByLabelText(RIR)).not.toBeInTheDocument()
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('results:update', { id: 'r2', date: '2026-01-08', sets: rate([3, 2, 0]) })
  })
})

describe('the coach’s own exercises', () => {
  const inPlan = { ...SPLIT_SQUAT, name: 'Landmine press', ownId: 'o1', bodyParts: ['shoulders'] }
  const plan = { sets: 3, measure: 'reps', target: '6–8', weight: '', note: '', rir: null, load: 'kg', level: '', rest: null }

  it('are found among the others, and picked without a copy of the name', async () => {
    showPage()
    await userEvent.click(button(t('client.addExercise')))
    await userEvent.type(sheet().getByLabelText(t('library.search')), 'land')
    expect(sheet().getByText('Znalezione: 1')).toBeInTheDocument()
    await userEvent.click(button(/^Landmine press.*Twoje/))
    expect(sheet().queryByLabelText(t('client.exerciseName'))).not.toBeInTheDocument()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('exercises:create', {
      trainingId: 't1',
      fields: { ...plan, target: '', ownId: 'o1' },
    })
  })

  it('are marked as favorites, like any other, and shown alone', async () => {
    backend.favorites = ['l1']
    showPage()
    await userEvent.click(button(t('client.addExercise')))
    expect(button('Ulubione: Bench Press')).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(button('Ulubione: Landmine press'))
    expect(backend.mutate).toHaveBeenLastCalledWith('favorites:set', { exerciseId: 'o1', isFavorite: true })
    await userEvent.click(button('Ulubione: Bench Press'))
    expect(backend.mutate).toHaveBeenLastCalledWith('favorites:set', { exerciseId: 'l1', isFavorite: false })

    await userEvent.click(sheet().getByRole('checkbox', { name: 'Ulubione' }))
    expect(sheet().getByText('Znalezione: 1')).toBeInTheDocument()
    await userEvent.selectOptions(sheet().getByLabelText('Mięśnie'), 'Brzuch')
    expect(sheet().getByText(t('library.nothing'))).toBeInTheDocument()
    await userEvent.click(button(t('library.clear')))
    expect(sheet().getByText('Znalezione: 3')).toBeInTheDocument()
  })

  it('are added with everything the filters need, then used in the training', async () => {
    backend.mutate.mockResolvedValue('o2')
    showPage()
    await userEvent.click(button(t('client.addExercise')))
    await userEvent.click(button(t('own.add')))
    await paste(sheet().getByLabelText(t('client.exerciseName')), 'Press')
    await userEvent.click(button('Barki'))
    await userEvent.click(button(t('own.secondary')))
    await userEvent.click(button('Triceps'))
    for (const [trait, value] of [['Sprzęt', 'Sztanga'], ['Rodzaj', 'Siłowe'], ['Poziom', 'Średni'], ['Mechanika', 'Wielostawowe']]) {
      await userEvent.selectOptions(sheet().getByLabelText(trait!), value!)
    }
    await paste(sheet().getByLabelText('Krok 1'), 'Stań prosto.')
    await userEvent.click(button(t('own.addVideo')))
    await paste(sheet().getByLabelText('Film 1'), 'https://vm.tiktok.com/ZM1/')
    expect(sheet().getByText(t('own.videoHint'))).toBeInTheDocument()
    expect(sheet().getByLabelText('Film 1')).toBeInvalid()
    await userEvent.clear(sheet().getByLabelText('Film 1'))
    await paste(sheet().getByLabelText('Film 1'), 'https://youtu.be/dQw4w9WgXcQ')
    // One trait is still missing.
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).not.toHaveBeenCalled()
    await userEvent.selectOptions(sheet().getByLabelText('Ruch'), 'Pchanie')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenCalledWith('ownExercises:create', {
      fields: {
        name: 'Press',
        primary: ['shoulders'],
        secondary: ['triceps'],
        equipment: 'barbell',
        category: 'strength',
        level: 'intermediate',
        mechanic: 'compound',
        force: 'push',
        instructions: ['Stań prosto.'],
        images: [],
        videos: ['https://youtu.be/dQw4w9WgXcQ'],
      },
    })
    // Saved, it goes on to the plan.
    expect(backend.mutate).toHaveBeenLastCalledWith('exercises:create', {
      trainingId: 't1',
      fields: { ...plan, target: '', ownId: 'o2' },
    })
    expect(sheet().getByRole('heading', { level: 2, name: 'Press' })).toBeInTheDocument()
    expect(sheet().getByLabelText(t('client.sets'))).toHaveValue(3)
  })

  it('are saved once also when adding the new one to the plan fails', async () => {
    showPage()
    backend.mutate.mockImplementation(async (name: string) => {
      if (name === 'exercises:create') throw new Error('offline')
      return 'o2'
    })
    await userEvent.click(button(t('client.addExercise')))
    await userEvent.click(button(t('own.add')))
    await paste(sheet().getByLabelText(t('client.exerciseName')), 'Press')
    for (const select of sheet().getAllByRole('combobox')) {
      await userEvent.selectOptions(select, within(select).getAllByRole('option')[1]!)
    }
    await userEvent.click(button(t('client.save')))
    // Back in the picker, where the saved one can be tapped again.
    expect(await screen.findByRole('alert')).toHaveTextContent(t('client.failed'))
    expect(sheet().getByLabelText(t('library.search'))).toHaveValue('Press')
    expect(backend.mutate.mock.calls.map(([name]) => name)).toEqual(['ownExercises:create', 'exercises:create'])
  })

  it('forget a failed add once the coach has been to one of their own', async () => {
    showPage()
    backend.mutate.mockRejectedValueOnce(new Error('offline'))
    await userEvent.click(button(t('client.addExercise')))
    await userEvent.click(button(/^Bench Press/))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await userEvent.click(button('Zmień: Landmine press'))
    await userEvent.click(sheet().getByRole('button', { name: t('sheet.back') }))
    expect(sheet().getByLabelText(t('library.search'))).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('are not added to the plan when the coach cancels while the new one is still being saved', async () => {
    showPage()
    let finish = (_: string) => {}
    backend.mutate.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)))
    await userEvent.click(button(t('client.addExercise')))
    await userEvent.click(button(t('own.add')))
    await paste(sheet().getByLabelText(t('client.exerciseName')), 'Press')
    for (const select of sheet().getAllByRole('combobox')) {
      await userEvent.selectOptions(select, within(select).getAllByRole('option')[1]!)
    }
    await userEvent.click(button(t('client.save')))
    await userEvent.click(sheet().getByRole('button', { name: t('sheet.back') }))
    await act(async () => finish('o2'))
    expect(backend.mutate.mock.calls.map(([name]) => name)).toEqual(['ownExercises:create'])
    expect(sheet().getByLabelText(t('library.search'))).toHaveValue('')
  })

  it('are changed and deleted from the list, only after asking', async () => {
    showPage()
    await userEvent.click(button(t('client.addExercise')))
    expect(screen.queryByRole('button', { name: 'Zmień: Bench Press' })).not.toBeInTheDocument()
    await userEvent.click(button('Zmień: Landmine press'))
    await userEvent.type(sheet().getByLabelText(t('client.exerciseName')), ' 2')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('ownExercises:update', {
      id: 'o1',
      fields: { ...OWN_IN_FULL, name: 'Landmine press 2' },
    })
    await userEvent.click(button('Zmień: Landmine press'))
    await userEvent.click(button(t('own.remove')))
    expect(screen.getByText(t('own.removeWarning'))).toBeInTheDocument()
    waitUntilArmed()
    await userEvent.click(button(t('own.remove')))
    expect(backend.mutate).toHaveBeenLastCalledWith('ownExercises:remove', { id: 'o1' })
    expect(sheet().getByLabelText(t('library.search'))).toBeInTheDocument()
  })

  it('play their videos in the plan, and change there for every plan', async () => {
    showPage([{ id: 't1', name: 'A', color: 'a', exercises: [inPlan] }])
    await userEvent.click(button(/^Landmine press/))
    await userEvent.click(button(t('library.howTo')))
    expect(sheet().getByText('Stań prosto.')).toBeInTheDocument()
    expect(sheet().getByTitle('YouTube, film 1')).toHaveAttribute('src', 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
    expect(sheet().getByTitle('TikTok, film 2')).toHaveAttribute('src', 'https://www.tiktok.com/player/v1/7106594312292453675')
    await userEvent.click(button(t('library.howTo')))
    await userEvent.click(button(t('client.changeExercise')))
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('exercises:update', { id: 'e2', fields: { ...plan, ownId: 'o1' } })
    await userEvent.click(button(t('client.changeExercise')))
    await userEvent.click(button(t('own.change')))
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('ownExercises:update', { id: 'o1', fields: OWN_IN_FULL })
  })

  it('leave a card once deleted, with the results and a way to take it out', async () => {
    showPage([{ id: 't1', name: 'A', color: 'a', exercises: [{ ...RDL, name: '', bodyParts: [], missing: 'deleted' }] }])
    await userEvent.click(button(/^Ćwiczenie usunięte/))
    expect(sheet().getByRole('button', { name: /8, 6\s*Ciężar:\s*80 kg/ })).toBeInTheDocument()
    expect(sheet().queryByRole('button', { name: t('client.addResult') })).not.toBeInTheDocument()
    expect(sheet().queryByRole('button', { name: t('client.changeExercise') })).not.toBeInTheDocument()
    await userEvent.click(button(t('client.removeExercise')))
    waitUntilArmed()
    await userEvent.click(button(t('client.removeExercise')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('exercises:remove', { id: 'e1' })
  })
})

describe('comments', () => {
  const MESSAGE = { text: 'Boli kolano', authorName: 'Marek', isMine: false, at: Date.UTC(2026, 11, 21, 12) }
  const REPLY = { id: 'c2', text: 'Mniej kg', authorName: 'Ola', isMine: true, at: Date.UTC(2026, 11, 21, 13) }

  it('shows nothing about comments to a coach when there are none', async () => {
    showPage()
    expect(screen.queryByRole('button', { name: /^Komentarze/ })).not.toBeInTheDocument()
    await userEvent.click(button(/^RDL/))
    expect(sheet().queryByRole('heading', { name: t('comments.title') })).not.toBeInTheDocument()
  })

  it('lets the coach answer a comment but not change it', async () => {
    backend.comments = [{ ...MESSAGE, id: 'c1', replies: [] }]
    showPage([{ id: 't1', name: 'A', color: 'a', hasComments: true, exercises: [{ ...RDL, hasComments: true }] }])
    await userEvent.click(button(/^RDL.*Są komentarze/))
    expect(sheet().getByText('Boli kolano')).toBeInTheDocument()
    expect(sheet().queryByRole('button', { name: t('comments.change') })).not.toBeInTheDocument()
    expect(sheet().queryByRole('button', { name: t('comments.add') })).not.toBeInTheDocument()
    await userEvent.click(button(t('comments.reply')))
    await userEvent.type(screen.getByLabelText(t('comments.yourReply')), 'Mniej kg')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('comments:reply', { to: 'c1', text: 'Mniej kg' })
  })

  it('says when one under an exercise could not be marked as read', async () => {
    backend.comments = [{ ...MESSAGE, id: 'c1', isNew: true, replies: [] }]
    backend.mutate.mockRejectedValue(new Error('offline'))
    showPage([{ id: 't1', name: 'A', color: 'a', hasComments: true, exercises: [{ ...RDL, hasComments: true }] }])
    await userEvent.click(button(/^RDL.*Są komentarze/))
    await userEvent.click(button(t('comments.markRead')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('comments:markRead', { id: 'c1' })
    expect(await sheet().findByRole('alert')).toHaveTextContent(t('client.failed'))
  })

  it('changes and deletes one’s own message', async () => {
    backend.comments = [{ ...MESSAGE, id: 'c1', replies: [REPLY] }]
    showPage([{ id: 't1', name: 'A', color: 'a', hasComments: true, exercises: [] }])
    await userEvent.click(button('Komentarze: A'))
    await userEvent.click(button(t('comments.change')))
    await userEvent.type(screen.getByLabelText(t('comments.yourReply')), '!')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('comments:update', { id: 'c2', text: 'Mniej kg!' })
    await userEvent.click(button(t('comments.change')))
    await userEvent.click(button(t('comments.remove')))
    await userEvent.click(button(t('comments.remove')))
    expect(backend.mutate).toHaveBeenLastCalledWith('comments:remove', { id: 'c2' })
  })
})

describe('an answer that comes late', () => {
  /** Holds the next change back until it is answered. */
  const hold = () => {
    let answer = () => {}
    backend.mutate.mockReturnValueOnce(new Promise<null>((resolve) => (answer = () => resolve(null))))
    return () => act(async () => answer())
  }
  const text = () => screen.getByLabelText<HTMLTextAreaElement>(t('comments.yourReply'))

  it('to deleting a message leaves the one written since alone', async () => {
    backend.comments = [
      { id: 'c1', text: 'Boli', authorName: 'Marek', isMine: false, at: 0, isNew: false, replies: [{ id: 'c2', text: 'Mniej', authorName: 'Ola', isMine: true, at: 0 }] },
    ]
    showPage([{ id: 't1', name: 'A', color: 'a', hasComments: true, exercises: [] }])
    await userEvent.click(button('Komentarze: A'))
    await userEvent.click(button(t('comments.change')))
    await userEvent.click(button(t('comments.remove')))
    const answer = hold()
    await userEvent.click(button(t('comments.remove')))
    await userEvent.click(button(t('client.cancel')))
    await userEvent.click(button(t('comments.reply')))
    await userEvent.type(text(), 'B')
    await answer()
    expect(text()).toHaveValue('B')
  })

  it.each([
    ['saving a result', /5 stycznia 2026/, 'client.save'],
    ['deleting a result', /5 stycznia 2026/, 'client.removeResult'],
    ['saving an exercise', 'client.changeExercise', 'client.save'],
    ['taking an exercise out', 'client.changeExercise', 'client.removeExercise'],
  ] as const)('to %s leaves the form opened since alone', async (_, form, action) => {
    showPage()
    await userEvent.click(button(/^RDL/))
    await userEvent.click(button(typeof form === 'string' ? t(form) : form))
    if (action !== 'client.save') await userEvent.click(button(t(action)))
    const answer = hold()
    await userEvent.click(button(t(action)))
    // What would be entered now would be lost.
    if (action === 'client.save') expect(sheet().getAllByRole('spinbutton', { hidden: true })[0]!.closest('[inert]')).not.toBeNull()
    await userEvent.click(sheet().getByRole('button', { name: t('sheet.back') }))
    await userEvent.click(button(t('client.addResult')))
    const reps = () => within(sheet().getByRole('group', { name: 'Seria 1' })).getByLabelText('Powtórzenia')
    await userEvent.clear(reps())
    await userEvent.type(reps(), '11')
    await answer()
    expect(reps()).toHaveValue(11)
  })

  it('to deleting a reply closes its form also when the list is there first', async () => {
    const thread = { id: 'c1', text: 'Boli', authorName: 'Marek', isMine: false, at: 0, isNew: false }
    backend.comments = [{ ...thread, replies: [{ id: 'c2', text: 'Mniej', authorName: 'Ola', isMine: true, at: 0 }] }]
    const { rerender } = showPage([{ id: 't1', name: 'A', color: 'a', hasComments: true, exercises: [] }])
    await userEvent.click(button('Komentarze: A'))
    await userEvent.click(button(t('comments.change')))
    await userEvent.click(button(t('comments.remove')))
    const answer = hold()
    await userEvent.click(button(t('comments.remove')))
    backend.comments = [{ ...thread, replies: [] }]
    rerender(<Client id="u2" />)
    // A press beside the sheet closes it only when there is nothing to lose.
    fireEvent.click(screen.getByRole('dialog'))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await answer()
    fireEvent.click(screen.getByRole('dialog'))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })

  it('to taking an exercise out closes its sheet also when the plan is there first', async () => {
    window.history.replaceState(null, '', '/clients/u2/plan/e1')
    const { rerender } = showPage()
    await userEvent.click(button(t('client.changeExercise')))
    await userEvent.click(button(t('client.removeExercise')))
    const answer = hold()
    waitUntilArmed()
    await userEvent.click(button(t('client.removeExercise')))
    const page = backend.page as { trainings: { exercises: { id: string }[] }[] }
    backend.page = { ...page, trainings: page.trainings.map((each) => ({ ...each, exercises: each.exercises.filter(({ id }) => id !== 'e1') })) }
    rerender(<Client id="u2" />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    await answer()
    // Its address goes with it.
    expect(window.location.pathname).toBe('/clients/u2/plan')
  })

  it('to a change of the cycle leaves the sheet opened since alone', async () => {
    showPage()
    await userEvent.click(button(t('client.editPlan')))
    const answer = hold()
    await userEvent.click(button(t('client.save')))
    await userEvent.click(button(t('sheet.close')))
    await userEvent.click(button(t('client.editPlan')))
    fireEvent.change(sheet().getByLabelText(t('cycle.repeats')), { target: { value: '7' } })
    await answer()
    expect(sheet().getByLabelText(t('cycle.repeats'))).toHaveValue(7)
  })
})

it('keeps an open sheet with what is typed in it when a tablet is turned', async () => {
  let isPhone = false
  const listeners = new Set<() => void>()
  vi.stubGlobal('matchMedia', () => ({
    get matches() {
      return isPhone
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }))
  const turn = () => {
    isPhone = !isPhone
    act(() => listeners.forEach((listener) => listener()))
  }
  for (const viewer of ['coach', 'client']) {
    showPage()
    backend.page = { ...(backend.page as object), viewer }
    cleanup()
    render(<Client id="u2" />)
    await userEvent.click(button(/^RDL/))
    await userEvent.click(button(t('client.addResult')))
    const reps = () => within(sheet().getByRole('group', { name: 'Seria 1' })).getByLabelText('Powtórzenia')
    await userEvent.clear(reps())
    await userEvent.type(reps(), '11')
    turn()
    expect(reps()).toHaveValue(11)
    turn()
    expect(reps()).toHaveValue(11)
    cleanup()
  }
  vi.unstubAllGlobals()
})

it('offers a new plan only when the client has nothing left to do', () => {
  showPage([])
  expect(screen.getByRole('button', { name: t('plans.give') })).toBeInTheDocument()
  cleanup()
  showPage()
  expect(screen.queryByRole('button', { name: t('plans.replace') })).not.toBeInTheDocument()
  cleanup()
  backend.page = { ...(backend.page as object), current: null }
  render(<Client id="u2" />)
  expect(screen.getByRole('button', { name: t('plans.extend') })).toBeInTheDocument()
  expect(screen.getByRole('button', { name: t('plans.replace') })).toBeInTheDocument()
})

it('copies the plan for another client, as a draft', async () => {
  backend.mutate.mockResolvedValue('p9')
  showPage()
  await userEvent.click(screen.getByRole('button', { name: t('plans.copy') }))
  const sheet = within(screen.getByRole('dialog'))
  expect(sheet.queryByRole('button', { name: 'Marek' })).not.toBeInTheDocument()
  await userEvent.click(sheet.getByRole('button', { name: 'Ewa' }))
  expect(backend.mutate).toHaveBeenLastCalledWith('programs:prepare', {
    clientId: 'u3',
    from: { kind: 'client', clientId: 'u2' },
  })
  expect(window.location.pathname).toBe('/plans/p9')
  window.history.replaceState(null, '', '/')
})

describe('changes that aren’t saved yet', () => {
  const bar = () => within(screen.getByRole('region', { name: t('unsaved.title') }))

  it('open a reminder each time the coach comes to the plan, which can save them all', async () => {
    const { unmount } = showUnsaved()
    expect(sheet().getByRole('heading', { name: t('unsaved.notYet') })).toBeInTheDocument()
    expect(sheet().getByText(/Marek trenuje według starego/)).toHaveTextContent('dzisiaj o')
    expect(sheet().getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
      'Zmienione ćwiczenie: RDL', 'Usunięte ćwiczenie: Split squat', 'Dodany trening: Nowy',
    ])
    await userEvent.click(sheet().getByRole('button', { name: t('unsaved.goOn') }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()

    // Another page of the client is another screen.
    unmount()
    showUnsaved()
    await userEvent.click(sheet().getByRole('button', { name: t('unsaved.save') }))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('savedPlans:save', { clientId: 'u2' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('open no reminder when they are made here, only a bar that leads to their list', async () => {
    const { rerender } = showPage()
    backend.page = { ...(backend.page as object), unsaved: { at: Date.now(), changes: [{ kind: 'changed', what: 'cycle', name: '' }] } }
    rerender(<Client id="u2" />)
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(bar().getByText('1 niezapisana zmiana')).toBeInTheDocument()
    await userEvent.click(bar().getByRole('button', { name: t('unsaved.show') }))
    expect(sheet().getByText(t('review.cycle'))).toBeInTheDocument()
  })

  it('are marked in the plan, where what is removed can’t be changed any more', async () => {
    showUnsaved()
    await userEvent.click(sheet().getByRole('button', { name: t('unsaved.goOn') }))
    const row = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })
    expect(row('RDL')).toHaveTextContent(t('unsaved.marks.changed'))
    expect(row('Split squat')).toHaveTextContent(t('unsaved.marks.removed'))
    expect(button(t('client.addExercise'))).toBeInTheDocument()
    await userEvent.click(button('Stary'))
    expect(screen.queryByRole('button', { name: t('client.addExercise') })).not.toBeInTheDocument()
    await userEvent.click(button('Nowy'))
    // The training says it for everything in it.
    expect(row('Dipy')).not.toHaveTextContent(t('unsaved.marks.added'))
    expect(screen.getByRole('heading', { name: new RegExp(`Nowy.*${t('unsaved.marks.added')}`) })).toBeInTheDocument()
    await userEvent.click(button('Trening A'))
    expect(screen.queryByRole('button', { name: t('client.moveExercise', { name: 'Split squat' }) })).not.toBeInTheDocument()

    await userEvent.click(row('Split squat'))
    expect(sheet().queryByRole('button', { name: t('client.changeExercise') })).not.toBeInTheDocument()
  })

  it('are discarded only after a question', async () => {
    showUnsaved()
    await userEvent.click(sheet().getByRole('button', { name: t('unsaved.goOn') }))
    await userEvent.click(bar().getByRole('button', { name: t('unsaved.discard') }))
    expect(bar().getByRole('alert')).toHaveTextContent('Przepadną wszystkie zmiany (3). Marek zachowa obecny plan.')
    await userEvent.click(bar().getByRole('button', { name: t('unsaved.keep') }))
    expect(backend.mutate).not.toHaveBeenCalled()
    await userEvent.click(bar().getByRole('button', { name: t('unsaved.discard') }))
    await userEvent.click(bar().getByRole('button', { name: t('unsaved.discardAll') }))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('savedPlans:discard', { clientId: 'u2' })
  })

  it('stay when saving fails, and it says why', async () => {
    showUnsaved()
    backend.mutate.mockRejectedValue(new ConvexError({ code: 'STEP_BEGUN' }))
    await userEvent.click(sheet().getByRole('button', { name: t('unsaved.save') }))
    expect(sheet().getByRole('alert')).toHaveTextContent(t('unsaved.stepBegun'))
    backend.mutate.mockRejectedValue(new Error('offline'))
    await userEvent.click(sheet().getByRole('button', { name: t('unsaved.goOn') }))
    await userEvent.click(bar().getByRole('button', { name: t('unsaved.save') }))
    expect(bar().getByRole('alert')).toHaveTextContent(t('client.failed'))
  })

  it('are told as gone once the client has finished the plan first', async () => {
    showUnsaved({ unsaved: null, hasLostChanges: true })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByText(t('unsaved.lost', { name: 'Marek' }))).toBeInTheDocument()
    await userEvent.click(button(t('unsaved.lostSeen')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('savedPlans:seeLost', { clientId: 'u2' })
  })
})
