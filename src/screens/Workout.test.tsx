import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../../convex/_generated/dataModel'
import { BODY_PARTS } from '../../convex/model/bodyParts'
import { today } from '../lib/dates'
import { t } from '../test/t'
import { ClientHome } from './ClientHome'
import { Workout } from './Workout'

const backend = vi.hoisted(() => ({ queries: {} as Record<string, unknown>, mutate: vi.fn() }))
vi.mock('convex/react', () => ({
  useQuery: (query: FunctionReference<'query'>, args: unknown) =>
    args === 'skip' ? undefined : backend.queries[getFunctionName(query)],
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) =>
    backend.mutate(getFunctionName(mutation), args),
}))

const CYCLE = { cycle: { kind: 'simple', repeats: 2 }, steps: [{ key: '1', finishedOn: null, trainings: 1 }, { key: '2', finishedOn: null, trainings: 1 }], current: '1', shown: '1' }
const ME = 'u2' as Id<'users'>
type Result = { id: string; date: string }
/** An exercise of the round the client is at; its result of today, if any, is this round's. */
const exercise = (id: string, name: string, fields: { results?: Result[]; done?: Result | null; [field: string]: unknown } = {}) => ({
  id,
  name,
  sets: 2,
  measure: 'reps',
  target: '6–8',
  note: '',
  bodyParts: [],
  hasComments: false,
  results: [],
  done: fields.results?.findLast(({ date }) => date === today()) ?? null,
  ...fields,
})
const LAST_TIME = { id: 'r1', date: '2026-01-05', sets: [{ amount: 8, kg: 80 }, { amount: 7, kg: 75 }] }
const ruler = async (what: string, keys: string) => {
  screen.getByRole('slider', { name: `${what}: miarka` }).focus()
  await userEvent.keyboard(keys)
}
const todays = (count: number) => ({ id: 'r2', date: today(), sets: Array(count).fill({ amount: 9, kg: 82.5 }) })

const setPage = (exercises: unknown[], fields: object = {}) => {
  backend.queries['trainings:ofClient'] = {
    id: ME,
    name: 'Marek',
    viewer: 'client',
    ...CYCLE,
    trainings: [{ id: 't1', name: 'Trening A', color: 'a', hasComments: false, decision: null, exercises, ...fields }],
    week: { sets: 0, bodyParts: BODY_PARTS.map((part) => ({ part, sets: 0 })) },
  }
}
const start = (exercises: unknown[]) => {
  setPage(exercises)
  return render(<Workout id="t1" clientId={ME} />)
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const card = () => screen.getByRole('heading', { level: 2, name: /^(RDL|Dipy|Plank)$/ })

beforeEach(() => {
  backend.queries = { 'comments:list': [], 'coachings:coach': { name: 'Ola' }, 'billing:current': { id: 'free' } }
  backend.mutate.mockReset().mockResolvedValue(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  window.history.replaceState(null, '', '/')
})

describe('a client’s start', () => {
  it('shows their trainings without a way to change them, and starts one', async () => {
    setPage([exercise('e1', 'RDL', { results: [LAST_TIME] })])
    render(<ClientHome id={ME} firstName="Marek" />)
    for (const name of [t('client.addTraining'), t('client.addExercise'), /^Zmień trening/]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    }
    await userEvent.click(button(/^RDL/))
    const sheet = within(screen.getByRole('dialog'))
    expect(sheet.getByRole('button', { name: t('client.addResult') })).toBeInTheDocument()
    expect(sheet.queryByRole('button', { name: t('client.changeExercise') })).not.toBeInTheDocument()
    await userEvent.click(button(t('sheet.close')))
    await userEvent.click(button(t('workout.start')))
    expect(window.location.pathname).toBe('/trainings/t1')
  })

  it('skips a training only after asking, and has nothing to start once the cycle is over', async () => {
    setPage([exercise('e1', 'RDL')])
    const { unmount } = render(<ClientHome id={ME} firstName="Marek" />)
    expect(screen.getByText('Cykl 1 z 2')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('client.editPlan') })).not.toBeInTheDocument()
    await userEvent.click(button(t('cycle.skip')))
    expect(backend.mutate).not.toHaveBeenCalled()
    await userEvent.click(button(t('cycle.skip')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('trainings:skip', { id: 't1', step: '1', date: today() })
    unmount()

    setPage([exercise('e1', 'RDL')], { decision: { isSkipped: true, date: '2026-01-05' } })
    Object.assign(backend.queries['trainings:ofClient'] as object, { current: null })
    render(<ClientHome id={ME} firstName="Marek" />)
    expect(screen.getByText(t('cycle.over'))).toBeInTheDocument()
    expect(screen.getByText('Pominięty 5 sty')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('workout.start') })).not.toBeInTheDocument()
  })

  it('leaves a comment on the training', async () => {
    setPage([exercise('e1', 'RDL')])
    render(<ClientHome id={ME} firstName="Marek" />)
    await userEvent.click(button('Komentarze: Trening A'))
    await userEvent.click(button(t('comments.add')))
    await userEvent.type(screen.getByLabelText(t('comments.yours')), 'Za ciężko')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('comments:create', {
      trainingId: 't1',
      exerciseId: undefined,
      text: 'Za ciężko',
    })
    expect(button(t('comments.add'))).toBeInTheDocument()
  })
})

describe('how far each exercise has come, on the Training page', () => {
  const EASY = [{ role: 'main', level: 'easy', seconds: 1200 }]
  const EXERCISES = [
    exercise('e1', 'RDL', { results: [todays(2)] }),
    exercise('e2', 'Dipy', { results: [todays(1)] }),
    exercise('e3', 'Plank', { results: [todays(1)], isSkipped: true }),
    exercise('e4', 'Wiosłowanie', { isSkipped: true }),
    exercise('e5', 'Przysiad'),
  ]
  const show = (fields: object = {}) => {
    setPage(EXERCISES, { endurance: { parts: EASY, done: null, last: null, isSkipped: true }, ...fields })
    render(<ClientHome id={ME} firstName="Marek" />)
  }
  /** The marks of each row, and the sets done where not all of them are. */
  const marks = () =>
    ['RDL', 'Dipy', 'Plank', 'Wiosłowanie', 'Przysiad', t('endurance.short')].map((name) => {
      const row = within(screen.getAllByText(name).map((each) => each.closest('li')).find((each) => each)!)
      const of = row.queryByText('1 z 2') ? ['1 z 2'] : []
      return [...row.queryAllByRole('img').map((icon) => icon.getAttribute('aria-label')), ...of].join(', ')
    })

  it('has the checkmark only with every set done, a dot while it is going on, and says what was skipped', () => {
    show()
    const skipped = t('client.skipped')
    expect(marks()).toEqual([t('client.done'), `${t('client.inProgress')}, 1 z 2`, `${skipped}, 1 z 2`, skipped, '', expect.stringContaining(skipped)])
  })

  it('has nothing in progress once the training is completed', () => {
    show({ decision: { isSkipped: false, date: today() } })
    expect(marks().slice(0, 3)).toEqual([t('client.done'), '1 z 2', `${t('client.skipped')}, 1 z 2`])
  })
})

describe('a training, card by card', () => {
  it('opens the recordings of an exercise from its card, and from its details over what is being written', async () => {
    backend.queries['users:me'] = { id: ME, role: 'client' }
    backend.queries['recordings:ofExercise'] = {
      clientName: 'Marek', recordings: [], elsewhere: [], places: { used: 0, limit: 5, isFull: false, canUpgrade: false, isStorageFull: false },
    }
    start([exercise('e1', 'RDL'), exercise('e2', '', { missing: 'deleted' })])
    await userEvent.click(button(t('recordings.title')))
    expect(button(t('recordings.choose'))).toBeInTheDocument()
    await userEvent.click(button(t('sheet.close')))
    expect(button(t('recordings.title'))).toHaveFocus()

    await userEvent.click(button(t('workout.details')))
    const details = within(screen.getByRole('dialog'))
    await userEvent.click(details.getByRole('button', { name: t('comments.add') }))
    await userEvent.type(details.getByLabelText(t('comments.yours')), 'Kolano')
    await userEvent.click(details.getByRole('button', { name: t('recordings.title') }))
    const recordings = within(screen.getByRole('dialog', { name: t('recordings.title') }))
    await userEvent.click(recordings.getByRole('button', { name: t('sheet.close') }))
    expect(details.getByLabelText(t('comments.yours'))).toHaveValue('Kolano')
    await userEvent.click(details.getByRole('button', { name: t('sheet.close') }))

    // Without the exercise there is nothing to film, but what was sent is still there.
    await userEvent.click(button(/^Ćwiczenie usunięte/))
    await userEvent.click(button(t('recordings.title')))
    expect(screen.getByRole('dialog', { name: t('recordings.title') })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('recordings.choose') })).not.toBeInTheDocument()
  })

  it('has a card with nothing to do for a deleted exercise', async () => {
    start([exercise('e1', '', { missing: 'deleted' }), exercise('e2', 'Dipy', { results: [todays(2)] })])
    // The rest is done, so it opens the end, which counts only what could be done.
    expect(screen.getByText(t('workout.end'))).toBeInTheDocument()
    expect(screen.getByText('1 z 1')).toBeInTheDocument()
    await userEvent.click(button(/^Ćwiczenie usunięte/))
    expect(screen.getByRole('heading', { level: 2, name: 'Ćwiczenie usunięte' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Powtórzenia')).not.toBeInTheDocument()
    await userEvent.click(button(t('workout.next')))
    expect(card()).toHaveTextContent('Dipy')
  })

  it('saves the first set, starting from the last set of the last time', async () => {
    start([exercise('e1', 'RDL', { results: [LAST_TIME] }), exercise('e2', 'Dipy')])
    expect(screen.getByText('Ćwiczenie 1 z 2')).toBeInTheDocument()
    expect(card()).toHaveTextContent('RDL')
    expect(screen.getByLabelText('Powtórzenia')).toHaveValue(7)
    expect(screen.getByLabelText('Ciężar, kg')).toHaveValue(75)
    // The ruler moves a mark at a time with the arrows, half a kilo for the weight.
    await ruler('Powtórzenia', '{ArrowRight}')
    await userEvent.clear(screen.getByLabelText('Ciężar, kg'))
    await userEvent.type(screen.getByLabelText('Ciężar, kg'), '82.5')
    await ruler('Ciężar, kg', '{ArrowLeft}{ArrowLeft}')
    await userEvent.click(button('Zapisz serię 1'))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('results:create', {
      exerciseId: 'e1',
      date: today(),
      sets: [{ amount: 8, kg: 81.5, rir: null }],
    })
  })

  it('shows how to do the exercise over the card, and keeps the numbers', async () => {
    backend.queries['library:guide'] = { images: [], instructions: ['Hinge at the hips.'] }
    start([exercise('e1', 'RDL', { libraryId: 'l1' }), exercise('e2', 'Dipy')])
    await userEvent.type(screen.getByLabelText('Powtórzenia'), '7')
    const typed = (screen.getByLabelText('Powtórzenia') as HTMLInputElement).value
    await userEvent.click(button(t('library.howTo')))
    expect(within(screen.getByRole('dialog')).getByText('Hinge at the hips.')).toBeInTheDocument()
    await userEvent.click(button(t('sheet.close')))
    expect(screen.queryByText('Hinge at the hips.')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Powtórzenia')).toHaveValue(Number(typed))
    // Dipy has no instructions.
    await userEvent.click(button(t('workout.skip')))
    expect(screen.queryByRole('button', { name: t('library.howTo') })).not.toBeInTheDocument()
  })

  it('starts a new round with nothing done, also when the round before was today', async () => {
    // Today's result is the round before's: the server says nothing is done in this round yet.
    start([exercise('e1', 'RDL', { target: '8–12', results: [todays(2)], done: null })])
    expect(screen.getByLabelText('Powtórzenia')).toHaveValue(9)
    expect(screen.getByLabelText('Ciężar, kg')).toHaveValue(82.5)
    await userEvent.click(button('Zapisz serię 1'))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('results:create', {
      exerciseId: 'e1',
      date: today(),
      sets: [{ amount: 9, kg: 82.5, rir: null }],
    })
  })

  it('adds the next sets to the same result, starting from the set just done', async () => {
    start([exercise('e1', 'RDL', { weight: '60–70', results: [LAST_TIME, todays(1)] })])
    expect(screen.getByLabelText('Powtórzenia')).toHaveValue(9)
    expect(screen.getByLabelText('Ciężar, kg')).toHaveValue(82.5)
    // What was done the round before is on a line of its own, and marked on the rulers, to go by.
    expect(card().closest('article')).toHaveTextContent('Ostatnio: 8 × 80 kg, 7 × 75 kg')
    expect(screen.getByRole('slider', { name: 'Ciężar, kg: miarka' })).toHaveAttribute('aria-valuetext', '82.5, ostatnio: 75')
    await userEvent.click(button('Zapisz serię 2'))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('results:update', {
      id: 'r2',
      date: today(),
      sets: [{ amount: 9, kg: 82.5, rir: null }, { amount: 9, kg: 82.5, rir: null }],
    })
  })

  it.each([
    ['the last set, within both ranges', { target: '6–8', weight: '70–80' }, 7, 75],
    ['the coach’s minimum when it is above the last set', { target: '8–12', weight: '80–90' }, 8, 80],
    ['the coach’s maximum when the last set is above the range', { target: '4–6', weight: '60–70' }, 6, 70],
    ['the coach’s own values when they are not a range', { target: '10', weight: '80' }, 10, 80],
    ['the coach’s minimum when some sets were left out', { sets: 3, target: '6–8', weight: '70–80' }, 6, 70],
    ['the last time, however short, without the coach’s numbers', { sets: 3, target: '' }, 7, 75],
  ])('starts the first set from %s', (_, fields, amount, kg) => {
    start([exercise('e1', 'RDL', { results: [LAST_TIME], ...fields })])
    expect(screen.getByLabelText('Powtórzenia')).toHaveValue(amount)
    expect(screen.getByLabelText('Ciężar, kg')).toHaveValue(kg)
  })

  it('warns about a number outside what the coach suggested, on the ruler and on a saved set', async () => {
    const outside = t('workout.outside')
    const set = { id: 'r2', date: today(), sets: [{ amount: 7, kg: 72.5 }] }
    start([exercise('e1', 'RDL', { target: '6–8', weight: '60–70', results: [set] })])
    expect(screen.getByLabelText('Powtórzenia')).not.toHaveAccessibleDescription()
    expect(screen.getByLabelText('Ciężar, kg')).toHaveAccessibleDescription(outside)
    expect(button(`Popraw serię 1: 7 × 72,5 kg, ${outside}`)).toBeInTheDocument()
    await ruler('Ciężar, kg', '{ArrowLeft}'.repeat(5))
    expect(screen.getByLabelText('Ciężar, kg')).toHaveValue(70)
    expect(screen.getByLabelText('Ciężar, kg')).not.toHaveAccessibleDescription()
    await ruler('Powtórzenia', '{ArrowRight}{ArrowRight}')
    expect(screen.getByLabelText('Powtórzenia')).toHaveAccessibleDescription(outside)
    // An empty field has nothing to warn about, and a warning doesn't stop saving.
    await userEvent.clear(screen.getByLabelText('Powtórzenia'))
    expect(screen.getByLabelText('Powtórzenia')).not.toHaveAccessibleDescription()
    await userEvent.type(screen.getByLabelText('Powtórzenia'), '12')
    expect(button('Zapisz serię 2')).toBeEnabled()
  })

  it('starts at the coach’s lowest weight without a round before, and shows it', async () => {
    start([exercise('e1', 'RDL', { target: '6–8', weight: '60–70' })])
    expect(screen.getByLabelText('Ciężar, kg')).toHaveValue(60)
    expect(card().closest('article')).toHaveTextContent('Serie i powtórzenia: 2 × 6–8Ciężar: 60–70 kg')
    expect(card().closest('article')).not.toHaveTextContent('Ostatnio:')
  })

  it.each([undefined, '', 'lekko'])('needs no weight where the coach gave none: %s', async (weight) => {
    const before = { ...LAST_TIME, sets: [{ amount: 8, kg: null }, { amount: 7, kg: null }] }
    start([exercise('e1', 'Dipy', { weight, results: [before] })])
    expect(screen.getByLabelText('Ciężar, kg')).toHaveValue(null)
    expect(screen.getByRole('slider', { name: 'Ciężar, kg: miarka' })).toHaveAttribute('aria-valuetext', '–')
    expect(screen.getByText(t('workout.weightOptional'))).toBeInTheDocument()
    await userEvent.clear(screen.getByLabelText('Powtórzenia'))
    expect(button('Zapisz serię 1')).toBeDisabled()
    expect(screen.getByText(t('workout.fillAmount.reps'))).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Powtórzenia'), '9')
    await userEvent.click(button('Zapisz serię 1'))
    expect(backend.mutate).toHaveBeenCalledWith('results:create', expect.objectContaining({ sets: [{ amount: 9, kg: null, rir: null }] }))
  })

  it('still saves a weight where the coach gave none, and starts the next set from it', async () => {
    const now = { id: 'r2', date: today(), sets: [{ amount: 8, kg: 10 }] }
    start([exercise('e1', 'Dipy', { results: [now] })])
    expect(screen.getByLabelText('Ciężar, kg')).toHaveValue(10)
    await userEvent.click(button('Zapisz serię 2'))
    expect(backend.mutate).toHaveBeenCalledWith('results:update', expect.objectContaining({ sets: [{ amount: 8, kg: 10, rir: null }, { amount: 8, kg: 10, rir: null }] }))
  })

  it('leaves the weight empty when a set without one is corrected', async () => {
    const now = { id: 'r2', date: today(), sets: [{ amount: 8, kg: null }] }
    start([exercise('e1', 'Dipy', { results: [now] })])
    await userEvent.click(button(/^Popraw serię 1/))
    expect(screen.getByLabelText('Ciężar, kg')).toHaveValue(null)
    expect(button(t('workout.saveChange', { number: 1 }))).toBeEnabled()
  })

  it('saves a set only with both numbers where the coach gave a weight, 0 kg as no weight, and says when saving fails', async () => {
    backend.mutate.mockRejectedValue(new Error('offline'))
    start([exercise('e1', 'Plank', { measure: 'seconds', target: '45–60', weight: '5–10' }), exercise('e2', 'Dipy')])
    expect(screen.getByLabelText('Sekundy')).toHaveValue(45)
    await userEvent.clear(screen.getByLabelText('Ciężar, kg'))
    expect(button('Zapisz serię 1')).toBeDisabled()
    expect(screen.getByText(t('workout.fillSet'))).toBeInTheDocument()
    await userEvent.type(screen.getByLabelText('Ciężar, kg'), '0')
    expect(button('Zapisz serię 1')).toBeEnabled()
    expect(screen.getByText(t('workout.noWeight'))).toBeInTheDocument()
    await userEvent.click(button('Zapisz serię 1'))
    expect(backend.mutate).toHaveBeenCalledWith('results:create', expect.objectContaining({ sets: [{ amount: 45, kg: null, rir: null }] }))
    expect(await screen.findByRole('alert')).toHaveTextContent(t('client.failed'))
    expect(screen.getByLabelText('Sekundy')).toHaveValue(45)
    // Skipping needs neither number.
    await userEvent.clear(screen.getByLabelText('Sekundy'))
    expect(button('Zapisz serię 1')).toBeDisabled()
    await userEvent.click(button(t('workout.skip')))
    expect(card()).toHaveTextContent('Dipy')
  })

  it('asks for the resistance where the coach wants it, and for nothing else where they want nothing', async () => {
    const page = start([exercise('e1', 'RDL', { load: 'level', level: '5–7' })])
    expect(screen.queryByLabelText(t('client.weight'))).not.toBeInTheDocument()
    expect(screen.getByLabelText(t('client.loads.level'))).toHaveValue(5)
    await userEvent.click(button('Zapisz serię 1'))
    expect(backend.mutate).toHaveBeenLastCalledWith('results:create', { exerciseId: 'e1', date: today(), sets: [{ amount: 6, kg: null, rir: null, level: 5 }] })
    page.unmount()
    // Without a level from the coach it is optional, and starts empty.
    const empty = start([exercise('e1', 'RDL', { load: 'level' })])
    expect(screen.getByLabelText(t('client.loads.level'))).toHaveValue(null)
    await userEvent.click(button('Zapisz serię 1'))
    expect(backend.mutate).toHaveBeenLastCalledWith('results:create', expect.objectContaining({ sets: [{ amount: 6, kg: null, rir: null, level: null }] }))
    empty.unmount()
    start([exercise('e1', 'RDL', { load: 'none', weight: '60–70' })])
    expect(screen.queryByText(/60–70/)).not.toBeInTheDocument()
    expect(screen.getAllByRole('spinbutton')).toHaveLength(1)
    await userEvent.click(button('Zapisz serię 1'))
    expect(backend.mutate).toHaveBeenLastCalledWith('results:create', expect.objectContaining({ sets: [{ amount: 6, kg: null, rir: null }] }))
  })

  it('opens a saved set to correct it, also once every set is done', async () => {
    const { unmount } = start([exercise('e1', 'RDL', { sets: 3, results: [todays(2)] })])
    const saved = screen.getAllByRole('button', { name: /^Popraw serię 1:/ })[0]!
    await userEvent.click(saved)
    expect(saved).toHaveAttribute('aria-current', 'step')
    expect(screen.getByLabelText('Powtórzenia')).toHaveValue(9)
    expect(screen.getByLabelText('Ciężar, kg')).toHaveValue(82.5)
    await ruler('Powtórzenia', '{ArrowLeft}')
    await userEvent.click(button('Popraw serię 1'))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('results:update', {
      id: 'r2',
      date: today(),
      sets: [{ amount: 8, kg: 82.5, rir: null }, { amount: 9, kg: 82.5, rir: null }],
    })
    // Back to the next set, which can also be gone back to by hand.
    expect(button('Zapisz serię 3')).toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: /^Popraw serię 2:/ })[0]!)
    await userEvent.click(button(t('client.cancel')))
    expect(button('Zapisz serię 3')).toBeInTheDocument()
    unmount()
    start([exercise('e1', 'RDL', { results: [todays(2)] }), exercise('e2', 'Dipy')])
    await userEvent.click(button(t('workout.previous')))
    expect(screen.queryByLabelText('Powtórzenia')).not.toBeInTheDocument()
    await userEvent.click(screen.getAllByRole('button', { name: /^Popraw serię 2:/ })[0]!)
    expect(screen.getByLabelText('Powtórzenia')).toHaveValue(9)
    expect(button('Popraw serię 2')).toBeInTheDocument()
  })

  describe('asks how hard a set was', () => {
    const inScale = (effortScale: 'rir' | 'rpe') => (backend.queries['users:me'] = { effortScale })
    const ratings = (name: string) => within(screen.getByRole('group', { name }))
    const RIR = 'RIR'
    const RPE = 'RPE'
    const TARGET = { rir: { min: 1, max: 2 } }
    const rated = (...rirs: (number | undefined)[]) => ({
      id: 'r2', date: today(), sets: rirs.map((rir) => ({ amount: 8, kg: 60, ...(rir !== undefined && { rir }) })),
    })
    const savedSets = () => (backend.mutate.mock.lastCall![1] as { sets: unknown[] }).sets

    it('in reps left, with nothing chosen before, and saves it with the set', async () => {
      start([exercise('e1', 'RDL', { ...TARGET, sets: 3, results: [rated(3)] })])
      expect(ratings(RIR).getAllByRole('button').map((each) => each.textContent)).toEqual(['0', '1', '2', '3', '4', '5+'])
      expect(ratings(RIR).queryByRole('button', { pressed: true })).not.toBeInTheDocument()
      expect(screen.getByText('trener: 1–2')).toBeInTheDocument()
      expect(button('Popraw serię 1: 8 × 60 kg, RIR 3')).toHaveTextContent('8 × 60 kgRIR 3')
      await userEvent.click(ratings(RIR).getByRole('button', { name: '5+' }))
      await userEvent.click(button('Zapisz serię 2'))
      expect(savedSets()).toEqual([{ amount: 8, kg: 60, rir: 3 }, { amount: 8, kg: 60, rir: 5 }])
    })

    it('without having to answer, also after taking the answer back', async () => {
      start([exercise('e1', 'RDL', { results: [rated(3)] })])
      expect(screen.queryByText(/^trener:/)).not.toBeInTheDocument()
      const two = ratings(RIR).getByRole('button', { name: '2' })
      await userEvent.click(two)
      expect(two).toHaveAttribute('aria-pressed', 'true')
      await userEvent.click(two)
      expect(two).toHaveAttribute('aria-pressed', 'false')
      await userEvent.click(button('Zapisz serię 2'))
      expect(savedSets()).toEqual([{ amount: 8, kg: 60, rir: 3 }, { amount: 8, kg: 60, rir: null }])
    })

    it('in RPE when the coach chose it, kept as reps left', async () => {
      inScale('rpe')
      start([exercise('e1', 'RDL', { ...TARGET, sets: 3, results: [rated(3, 5)] })])
      expect(ratings(RPE).getAllByRole('button').map((each) => each.textContent)).toEqual(['6', '7', '8', '8,5', '9', '9,5', '10'])
      expect(screen.getByText('trener: 8–9')).toBeInTheDocument()
      expect(button('Popraw serię 1: 8 × 60 kg, RPE 7')).toBeInTheDocument()
      expect(button('Popraw serię 2: 8 × 60 kg, RPE ≤5')).toBeInTheDocument()
      await userEvent.click(ratings(RPE).getByRole('button', { name: '8,5' }))
      await userEvent.click(button('Zapisz serię 3'))
      expect(savedSets().at(-1)).toEqual({ amount: 8, kg: 60, rir: 1.5 })
    })

    it('and corrects it later, keeping one the scale has no button for', async () => {
      start([exercise('e1', 'RDL', { results: [rated(1.5, 2)] })])
      await userEvent.click(button(t('workout.previous')))
      await userEvent.click(button(/^Popraw serię 1:/))
      expect(ratings(RIR).queryByRole('button', { pressed: true })).not.toBeInTheDocument()
      expect(screen.getByText('teraz 1,5')).toBeInTheDocument()
      await userEvent.click(button('Popraw serię 1'))
      expect(savedSets()).toEqual(rated(1.5, 2).sets)
      await userEvent.click(button(/^Popraw serię 2:/))
      expect(ratings(RIR).getByRole('button', { pressed: true })).toHaveTextContent('2')
      await userEvent.click(ratings(RIR).getByRole('button', { name: '0' }))
      await userEvent.click(button('Popraw serię 2'))
      expect(savedSets()).toEqual(rated(1.5, 0).sets)
    })

    it('but not in reps left when the exercise counts time, where an earlier answer stays', async () => {
      const plank = exercise('e1', 'Plank', { ...TARGET, measure: 'seconds', results: [rated(3)] })
      const { unmount } = start([plank])
      expect(screen.queryByRole('group', { name: RIR })).not.toBeInTheDocument()
      expect(screen.queryByText(/^trener:/)).not.toBeInTheDocument()
      await userEvent.click(button('Popraw serię 1: 8 × 60 kg, RIR 3'.replace('8 × 60', '8 s × 60')))
      await userEvent.click(button('Popraw serię 1'))
      expect(savedSets()).toEqual(rated(3).sets)
      unmount()
      inScale('rpe')
      start([plank])
      expect(ratings(RPE).getAllByRole('button')).toHaveLength(7)
      expect(screen.getByText('trener: 8–9')).toBeInTheDocument()
    })

    it('in the new scale at once when the coach changes it halfway, keeping what was entered', async () => {
      const exercises = [exercise('e1', 'RDL', { ...TARGET, results: [rated(3)] })]
      const { rerender } = start(exercises)
      await ruler('Powtórzenia', '{ArrowRight}')
      await userEvent.click(ratings(RIR).getByRole('button', { name: '2' }))
      inScale('rpe')
      rerender(<Workout id="t1" clientId={ME} />)
      expect(ratings(RPE).getByRole('button', { pressed: true })).toHaveTextContent('8')
      expect(screen.getByLabelText('Powtórzenia')).toHaveValue(9)
      await userEvent.click(button('Zapisz serię 2'))
      expect(savedSets()).toEqual([...rated(3).sets, { amount: 9, kg: 60, rir: 2 }])
    })
  })

  it('shows how many exercises are done as a bar, not a card count', () => {
    start([exercise('e1', 'RDL', { results: [todays(2)] }), exercise('e2', 'Dipy'), exercise('e3', 'Plank')])
    const bar = screen.getByRole('progressbar', { name: t('workout.progress') })
    expect(bar).toHaveAttribute('aria-valuenow', '1')
    expect(bar).toHaveAttribute('aria-valuetext', '1 z 3')
  })

  it('stacks the exercises still to do under the card, in the order they come', async () => {
    start([exercise('e1', 'RDL'), exercise('e2', 'Dipy', { results: [todays(3)] }), exercise('e3', 'Plank'), exercise('e4', 'Wiosłowanie')])
    const article = card().closest('article')!
    const stack = [...article.parentElement!.children].filter((each) => each !== article).map((peek) => peek.textContent)
    // The furthest first, as they lie: Plank comes next, then Wiosłowanie; Dipy is done.
    expect(stack).toEqual(['Wiosłowanie', 'Plank'])
    expect(stack).not.toContain('Dipy')
  })

  it('opens the first card not done yet, and goes through the rest to the summary', async () => {
    start([exercise('e1', 'RDL', { results: [todays(2)] }), exercise('e2', 'Dipy'), exercise('e3', 'Plank')])
    expect(card()).toHaveTextContent('Dipy')
    await userEvent.click(button(t('workout.previous')))
    expect(card()).toHaveTextContent('RDL')
    await userEvent.click(button(t('workout.next')))
    await userEvent.click(button(t('workout.skip')))
    expect(card()).toHaveTextContent('Plank')
    await userEvent.click(button(t('workout.skip')))
    expect(screen.getByText(t('workout.end'))).toBeInTheDocument()
    expect(screen.getByText('2 z 6')).toBeInTheDocument()
    expect(screen.getByText('1 z 3')).toBeInTheDocument()
    expect(button(t('comments.add'))).toBeInTheDocument()
    // Completed only when the client says so, however much was skipped.
    expect(backend.mutate.mock.calls).toEqual([
      ['trainings:skipItem', { id: 't1', step: '1', item: 'e2' }],
      ['trainings:skipItem', { id: 't1', step: '1', item: 'e3' }],
    ])
    backend.mutate.mockClear()
    window.history.replaceState(null, '', '/trainings/t1')
    await userEvent.click(button(t('workout.complete')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('trainings:complete', { id: 't1', step: '1', date: today() })
    expect(window.location.pathname).toBe('/')
  })

  it('opens the topmost exercise neither done nor skipped, in the order they have by then', () => {
    const [done, skipped, begun, next] = [
      exercise('e1', 'Wiosłowanie', { results: [todays(2)] }),
      exercise('e2', 'RDL', { results: [todays(1)], isSkipped: true }),
      exercise('e3', 'Dipy', { results: [todays(1)] }),
      exercise('e4', 'Plank'),
    ]
    const { unmount } = start([done, skipped, begun, next])
    expect(card()).toHaveTextContent('Dipy')
    unmount()
    // Put in another order on the Training page meanwhile.
    const { unmount: leave } = start([done, skipped, next, begun])
    expect(card()).toHaveTextContent('Plank')
    leave()
    start([done, skipped])
    expect(screen.getByText(t('workout.end'))).toBeInTheDocument()
  })

  it('doesn’t open an exercise done on an earlier day of the cycle', () => {
    const earlier = { ...todays(2), date: '2026-01-05' }
    start([exercise('e1', 'RDL', { results: [earlier], done: earlier }), exercise('e2', 'Dipy')])
    expect(card()).toHaveTextContent('Dipy')
  })

  it('opens a skipped exercise again, without skipping it twice', async () => {
    start([exercise('e1', 'RDL', { isSkipped: true }), exercise('e2', 'Dipy')])
    await userEvent.click(button(t('workout.previous')))
    expect(card()).toHaveTextContent('RDL')
    expect(button(t('workout.saveSet', { number: 1 }))).toBeInTheDocument()
    await userEvent.click(button(t('workout.skip')))
    expect(card()).toHaveTextContent('Dipy')
    expect(backend.mutate).not.toHaveBeenCalled()
  })

  it('goes on at once when an exercise is skipped, and says when that wasn’t saved', async () => {
    backend.mutate.mockRejectedValueOnce(new Error('offline'))
    start([exercise('e1', 'RDL'), exercise('e2', 'Dipy')])
    await userEvent.click(button(t('workout.skip')))
    expect(card()).toHaveTextContent('Dipy')
    expect(screen.getByRole('alert')).toHaveTextContent(t('client.failed'))
  })

  it('skips nothing in a training that is completed already', async () => {
    const thatDay = { ...todays(1), date: '2026-01-05' }
    setPage([exercise('e1', 'RDL', { results: [thatDay], done: thatDay })], { decision: { isSkipped: false, date: '2026-01-05' } })
    render(<Workout id="t1" clientId={ME} />)
    await userEvent.click(button(t('workout.skip')))
    expect(screen.getByText(t('workout.end'))).toBeInTheDocument()
    expect(backend.mutate).not.toHaveBeenCalled()
  })

  it('opens a completed training on the day it was done, to correct its sets', async () => {
    const thatDay = { id: 'r1', date: '2026-01-05', sets: [{ amount: 8, kg: 80 }, { amount: 7, kg: 75 }] }
    setPage([exercise('e1', 'RDL', { results: [thatDay], done: thatDay })], { decision: { isSkipped: false, date: '2026-01-05' } })
    render(<Workout id="t1" clientId={ME} />)
    expect(screen.getByText('2 z 2')).toBeInTheDocument()
    await userEvent.click(button(t('workout.previous')))
    await userEvent.click(screen.getAllByRole('button', { name: /^Popraw serię 2:/ })[0]!)
    expect(screen.getByLabelText('Ciężar, kg')).toHaveValue(75)
    await ruler('Ciężar, kg', '{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}{ArrowRight}')
    await userEvent.click(button('Popraw serię 2'))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('results:update', {
      id: 'r1',
      date: '2026-01-05',
      sets: [{ amount: 8, kg: 80, rir: null }, { amount: 7, kg: 80, rir: null }],
    })
  })

  it('leaves whoever went elsewhere while it was being completed where they are', async () => {
    let answer = () => {}
    backend.mutate.mockReturnValueOnce(new Promise<null>((resolve) => (answer = () => resolve(null))))
    const { unmount } = start([exercise('e1', 'RDL', { sets: 1, results: [todays(1)] })])
    await userEvent.click(button(t('workout.complete')))
    unmount()
    window.history.replaceState(null, '', '/goals')
    await act(async () => answer())
    expect(window.location.pathname).toBe('/goals')
  })

  it('says that a training is completed, and stays when completing it fails', async () => {
    const done = [exercise('e1', 'RDL', { results: [todays(2)] })]
    backend.mutate.mockRejectedValue(new Error('offline'))
    const { unmount } = start(done)
    await userEvent.click(button(t('workout.complete')))
    expect(screen.getByRole('alert')).toHaveTextContent(t('client.failed'))
    unmount()
    setPage(done, { decision: { isSkipped: false, date: today() } })
    render(<Workout id="t1" clientId={ME} />)
    expect(screen.getByRole('status')).toHaveTextContent(t('workout.completed'))
    expect(screen.queryByRole('button', { name: t('workout.complete') })).not.toBeInTheDocument()
  })

  it('says when the training is not in the plan', () => {
    setPage([])
    render(<Workout id="nope" clientId={ME} />)
    expect(screen.getByText(t('workout.notFound'))).toBeInTheDocument()
  })
})
