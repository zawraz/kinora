import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BODY_PARTS } from '../../../convex/model/bodyParts'
import { today } from '../../lib/dates'
import type { ClientPage } from '../../lib/progress'
import { drag, layOut } from '../../test/drag'
import { t } from '../../test/t'
import { Plan } from './Plan'

const mutate = vi.hoisted(() => vi.fn())
vi.mock('convex/react', () => ({
  useQuery: () => undefined,
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => mutate(getFunctionName(mutation), args),
}))

const EXERCISE = { sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts: ['quads'], results: [], hasComments: false }
const training = (id: string, name: string, decision: unknown = null) => ({
  id,
  name,
  color: 'a',
  hasComments: false,
  decision,
  exercises: [{ ...EXERCISE, id: `${id}-e`, name: `${name} squat` }],
})

const page = (changes: Partial<ClientPage> = {}) =>
  ({
    id: 'u2',
    name: 'Marek',
    viewer: 'client',
    cycle: { kind: 'simple', repeats: 3 },
    steps: ['1', '2', '3'].map((key) => ({ key, finishedOn: key === '1' ? '2026-12-15' : null, trainings: 2 })),
    current: '2',
    shown: '2',
    draft: null,
    next: null,
    trainings: [training('a', 'Trening A', { isSkipped: false, date: '2026-12-21' }), training('b', 'Trening B')],
    week: { sets: 3, bodyParts: BODY_PARTS.map((part) => ({ part, sets: part === 'quads' ? 3 : 0 })) },
    summary: null,
    ...changes,
  }) as ClientPage

const show = (client: ClientPage) => render(<Plan client={client} onShow={() => {}} />)
const plates = () => within(screen.getByRole('group', { name: t('client.trainings') }))
const button = (name: string) => screen.getByRole('button', { name })
/** The buttons on the card in view: the others are out of reach. */
const inView = (name: string) => screen.queryAllByRole('button', { name }).filter((each) => !each.closest('[inert]'))

describe('the order of a training’s exercises', () => {
  beforeEach(() => mutate.mockReset().mockResolvedValue(null))

  it('changes by a grip, for the client too', async () => {
    const exercises = [
      { ...EXERCISE, id: 'e1', name: 'Przysiad' },
      { ...EXERCISE, id: 'e2', name: 'Dipy' },
    ]
    show(page({ trainings: [{ ...training('b', 'Trening B'), exercises }] as unknown as ClientPage['trainings'] }))
    // Rows that the keyboard can tell apart, as jsdom has no layout.
    layOut(screen.getAllByRole('listitem'))
    screen.getByRole('button', { name: t('client.moveExercise', { name: 'Przysiad' }) }).focus()
    await userEvent.keyboard(' ')
    await userEvent.keyboard('{ArrowDown}')
    await userEvent.keyboard(' ')
    expect(mutate).toHaveBeenCalledWith('trainings:reorder', { id: 'b', order: ['e2', 'e1'] })
    // Shown at once, before the server answers.
    const grips = screen.getAllByRole('button', { name: /^Przesuń:/ })
    expect(grips.map((each) => each.getAttribute('aria-label'))).toEqual([
      t('client.moveExercise', { name: 'Dipy' }),
      t('client.moveExercise', { name: 'Przysiad' }),
    ])
  })

  it('moves a held exercise only up and down', async () => {
    const exercises = [
      { ...EXERCISE, id: 'e1', name: 'Przysiad' },
      { ...EXERCISE, id: 'e2', name: 'Dipy' },
    ]
    show(page({ trainings: [{ ...training('b', 'Trening B'), exercises }] as unknown as ClientPage['trainings'] }))
    const rows = screen.getAllByRole('listitem')
    layOut(rows)
    const letGo = await drag(screen.getByRole('button', { name: t('client.moveExercise', { name: 'Przysiad' }) }), 60, 30)
    expect(rows[0]!.style.transform).toBe('translate3d(0px, 30px, 0)')
    await letGo()
  })
})

describe('an exercise in the list', () => {
  const before = { id: 'r1', date: '2026-12-14', sets: [{ amount: 8, kg: 80 }] }
  const now = { id: 'r2', date: '2026-12-21', sets: [{ amount: 10, kg: 90 }, { amount: 9, kg: 90 }] }
  const lastTime = () => t('workout.before')
  const withExercises = (decision: unknown, ...results: unknown[][]) =>
    page({
      trainings: [
        {
          ...training('b', 'Trening B', decision),
          exercises: results.map((each, index) => ({
            ...EXERCISE,
            id: `e${index}`,
            name: `E${index}`,
            results: each,
            // What was done in the round shown.
            done: each.includes(now) ? now : null,
          })),
        },
      ] as unknown as ClientPage['trainings'],
    })

  it('shows what was done once done, and last time only while still to do', () => {
    show(withExercises(null, [before, now], [before]))
    expect(screen.getByRole('button', { name: /^E0.*Powtórzenia:\s*10, 9\s*Ciężar:\s*90 kg/ })).toBeInTheDocument()
    expect(screen.getAllByText(lastTime())).toHaveLength(1)
  })

  it('starts a training over in a new round, even after the round before today', () => {
    const roundBefore = { ...before, date: today() }
    const { unmount } = show(withExercises(null, [roundBefore]))
    expect(screen.getByRole('button', { name: t('workout.start') })).toBeInTheDocument()
    unmount()
    show(page({ trainings: withExercises(null, [roundBefore]).trainings.map((training) => ({
      ...training,
      exercises: training.exercises.map((exercise) => ({ ...exercise, done: roundBefore })),
    })) as unknown as ClientPage['trainings'] }))
    expect(screen.getByRole('button', { name: t('workout.resume') })).toBeInTheDocument()
  })

  it('shows no last time on a completed training', () => {
    show(withExercises({ isSkipped: false, date: '2026-12-21' }, [before, now], [before]))
    expect(screen.getByRole('button', { name: /^E0.*Powtórzenia:\s*10, 9\s*Ciężar:\s*90 kg/ })).toBeInTheDocument()
    expect(screen.queryByText(lastTime())).not.toBeInTheDocument()
  })
})

describe('the trainings on a phone', () => {
  beforeEach(() => {
    mutate.mockReset()
    window.matchMedia = ((query: string) => ({
      matches: query.includes('max-width'),
      addEventListener: () => {},
      removeEventListener: () => {},
    })) as unknown as typeof window.matchMedia
  })
  afterEach(() => {
    // Other tests get the desktop again.
    delete (window as { matchMedia?: unknown }).matchMedia
  })

  it('are a deck that opens on the next training, with its buttons beside its name', async () => {
    show(page())
    expect(plates().getByRole('button', { name: 'Trening B' })).toHaveAttribute('aria-current', 'true')
    expect(plates().getByRole('button', { name: 'Trening A' })).not.toHaveAttribute('aria-current')
    expect(button(t('workout.start'))).toBeInTheDocument()
    expect(button(t('cycle.skip'))).toBeInTheDocument()

    // A finished training says when, and the week offers the next one without a skip.
    await userEvent.click(plates().getByRole('button', { name: 'Trening A' }))
    expect(inView(t('workout.start'))).toEqual([])
    expect(inView(t('cycle.skip'))).toEqual([])
    // Its results are corrected from each exercise's sheet.
    expect(screen.queryByRole('button', { name: /correct/i })).not.toBeInTheDocument()
    await userEvent.click(plates().getByRole('button', { name: t('client.thisWeek') }))
    expect(button(t('client.startNamed', { name: 'Trening B' }))).toBeInTheDocument()
    expect(inView(t('cycle.skip'))).toEqual([])
  })

  it('skip one only after asking, on its card', async () => {
    mutate.mockResolvedValue(null)
    show(page())
    await userEvent.click(button(t('cycle.skip')))
    expect(screen.getByText(t('cycle.skipWarning')).closest('[inert]')).toBeNull()
    expect(mutate).not.toHaveBeenCalled()
    await userEvent.click(button(t('client.cancel')))
    expect(screen.getByText(t('cycle.skipWarning')).closest('[inert]')).not.toBeNull()
    await userEvent.click(button(t('cycle.skip')))
    // The icon stays beside the name; the one that confirms is below it.
    await userEvent.click(screen.getAllByRole('button', { name: t('cycle.skip') }).at(-1)!)
    expect(mutate).toHaveBeenCalledExactlyOnceWith('trainings:skip', { id: 'b', step: '2', date: today() })
  })

  it('open on the body parts of a finished round, which the client confirms', async () => {
    const summary = { id: 's1', kind: 'simple', number: 1, all: 3, bodyParts: [{ part: 'chest', sets: 4 }] } as const
    show(page({ summary: summary as unknown as ClientPage['summary'] }))
    const title = t('summary.title.simple', { number: 1, all: 3 })
    expect(plates().getByRole('button', { name: title })).toHaveAttribute('aria-current', 'true')
    // The round's sets, not the week's.
    expect(screen.getByRole('img', { name: new RegExp(`^${t('review.mapLabel', { parts: t('bodyParts.chest') })}.*4`) })).toBeInTheDocument()
    await userEvent.click(button(t('summary.next.simple', { number: 2 })))
    expect(mutate).toHaveBeenCalledWith('trainings:seeSummary', { id: 's1' })
  })

  it('give the coach the same deck without the client’s buttons', () => {
    show(page({ viewer: 'coach' }))
    expect(plates().getByRole('button', { name: 'Trening B' })).toHaveAttribute('aria-current', 'true')
    expect(screen.queryByRole('button', { name: t('workout.start') })).not.toBeInTheDocument()
  })
})
