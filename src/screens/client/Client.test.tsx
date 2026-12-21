import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { BODY_PARTS } from '../../../convex/model/bodyParts'
import { today } from '../../lib/dates'
import { t } from '../../test/t'
import { Client } from './Client'

const backend = vi.hoisted(() => ({
  page: undefined as unknown,
  library: undefined as unknown,
  guide: undefined as unknown,
  comments: undefined as unknown,
  mutate: vi.fn(),
}))
vi.mock('convex/react', () => ({
  useQuery: (query: FunctionReference<'query'>) => {
    const name = getFunctionName(query)
    if (name === 'library:list') return backend.library
    if (name === 'library:guide') return backend.guide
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
    trainings,
    week: { sets: 2, bodyParts: BODY_PARTS.map((part) => ({ part, sets: part === 'hamstrings' ? 2 : 0 })) },
  }
  render(<Client id="u2" />)
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const sheet = () => within(screen.getByRole('dialog'))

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

beforeEach(() => {
  backend.library = [BENCH_PRESS, { ...BENCH_PRESS, id: 'l2', name: 'Plank', primary: ['abs'], equipment: 'body only' }]
  backend.comments = []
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
    expect(screen.getByText('Ciężar: z 50 na 80 kg')).toBeInTheDocument()
    fireEvent.pointerLeave(row)
    expect(screen.queryByText('Ciężar: z 50 na 80 kg')).not.toBeInTheDocument()

    await userEvent.click(row)
    expect(sheet().getByRole('img', { name: 'Ciężar: z 50 na 80 kg' })).toBeInTheDocument()
    expect(sheet().getByText('8, 6 × 80 kg')).toBeInTheDocument()
    await userEvent.click(sheet().getByRole('button', { name: t('client.quantities.reps') }))
    expect(sheet().getByRole('img', { name: 'Powtórzenia: 8' })).toBeInTheDocument()
    await userEvent.click(sheet().getByRole('button', { name: t('sheet.close') }))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('changing it', () => {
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
      sets: [{ amount: 8, kg: 80 }, { amount: 7, kg: 80 }, { amount: 7, kg: null }],
    })
    // Back to the graph.
    expect(button(t('client.addResult'))).toBeInTheDocument()
  })

  it('changes an old result, and deletes it only after asking', async () => {
    showPage()
    await userEvent.click(button(/^RDL/))
    await userEvent.click(button(/5 stycznia 2026/))
    await userEvent.click(button(t('client.removeResult')))
    expect(screen.getByRole('alert')).toHaveTextContent(t('client.removeResultWarning'))
    expect(backend.mutate).not.toHaveBeenCalled()
    await userEvent.click(button(t('client.removeResult')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('results:remove', { id: 'r1' })
  })

  it('adds an exercise picked from the library, found with a filter', async () => {
    showPage()
    await userEvent.click(button(t('client.addExercise')))
    expect(sheet().getByText('Znalezione: 2')).toBeInTheDocument()
    await userEvent.selectOptions(sheet().getByLabelText('Sprzęt'), 'Sztanga')
    expect(sheet().queryByRole('button', { name: /^Plank/ })).not.toBeInTheDocument()
    await userEvent.click(button(/^Bench Press/))
    expect(sheet().getByText('Lie down.')).toBeInTheDocument()
    // Cancelling goes back to the same search.
    await userEvent.click(button(t('client.cancel')))
    expect(sheet().getByLabelText('Sprzęt')).toHaveValue('barbell')
    await userEvent.click(button(/^Bench Press/))
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('exercises:create', {
      trainingId: 't1',
      fields: {
        name: 'Bench Press',
        sets: 3,
        measure: 'reps',
        target: '',
        note: '',
        bodyParts: ['chest', 'triceps'],
        libraryId: 'l1',
      },
    })
  })

  it('shows how to do an exercise from the library, without the pictures that don’t load', async () => {
    showPage([{ id: 't1', name: 'A', color: 'a', exercises: [{ ...SPLIT_SQUAT, libraryId: 'l1' }, RDL] }])
    await userEvent.click(button(/^Split squat/))
    expect(sheet().getByRole('heading', { name: t('library.howTo') })).toBeInTheDocument()
    expect(sheet().getAllByRole('img')).toHaveLength(2)
    fireEvent.error(sheet().getAllByRole('img')[0]!)
    expect(sheet().getAllByRole('img')).toHaveLength(1)
    await userEvent.click(button(t('sheet.close')))
    await userEvent.click(button(/^RDL/))
    expect(sheet().queryByRole('heading', { name: t('library.howTo') })).not.toBeInTheDocument()
  })

  it('adds an exercise with its body parts, and keeps what was typed when saving fails', async () => {
    showPage()
    backend.mutate.mockRejectedValueOnce(new Error('offline'))
    await userEvent.click(button(t('client.addExercise')))
    await userEvent.click(button(t('library.typeOwn')))
    await userEvent.type(screen.getByLabelText(t('client.exerciseName')), 'Hip thrust')
    await userEvent.click(sheet().getByRole('button', { name: t('bodyParts.glutes') }))
    await userEvent.click(button(t('client.save')))
    expect(await screen.findByRole('alert')).toHaveTextContent(t('client.failed'))
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('exercises:create', {
      trainingId: 't1',
      fields: { name: 'Hip thrust', sets: 3, measure: 'reps', target: '', note: '', bodyParts: ['glutes'] },
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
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
    await userEvent.click(button(t('client.removeExercise')))
    expect(backend.mutate).toHaveBeenLastCalledWith('exercises:remove', { id: 'e2' })
  })

  it('adds the first training', async () => {
    showPage([])
    expect(screen.getByText(t('client.noTrainings'))).toBeInTheDocument()
    await userEvent.click(button(t('client.addTraining')))
    await userEvent.type(screen.getByLabelText(t('client.trainingName')), 'Trening A{Enter}')
    expect(backend.mutate).toHaveBeenLastCalledWith('trainings:create', { clientId: 'u2', name: 'Trening A' })
  })

  it('renames a training', async () => {
    showPage()
    await userEvent.click(button('Zmień trening: Trening A'))
    await userEvent.type(screen.getByLabelText(t('client.trainingName')), ' i nogi{Enter}')
    expect(backend.mutate).toHaveBeenLastCalledWith('trainings:rename', { id: 't1', name: 'Trening A i nogi' })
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
