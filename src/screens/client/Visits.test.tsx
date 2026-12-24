import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConvexError } from 'convex/values'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../../../convex/_generated/dataModel'
import { setLanguage } from '../../i18n'
import { today } from '../../lib/dates'
import { t } from '../../test/t'
import { ClientLastVisit, ClientVisits, LastVisit, Visits } from './Visits'

type Visit = { id: string; at: number; date: string; kind: string; done: string; next: string; isPublic: boolean }
type Update = (store: unknown, args: unknown) => void
const backend = vi.hoisted(() => ({
  about: undefined as unknown,
  last: undefined as unknown,
  visits: [] as unknown[],
  /** The optimistic changes that wait for their answer. */
  waiting: [] as ((visits: unknown[]) => unknown[])[],
  status: 'Exhausted',
  asked: [] as [string, unknown][],
  loadMore: vi.fn(),
  mutate: vi.fn(),
}))
vi.mock('convex/react', async (original) => {
  const run = (name: string) => (args: unknown) => backend.mutate(name, args)
  /** Like the real one: the change shows over what the server has until it is answered or refused. */
  const optimistic = (name: string, update: Update) => async (args: unknown) => {
    const apply = (visits: unknown[]) => {
      let changed = visits
      const getAllQueries = () => [{ args: { clientId: 'u2', paginationOpts: {} }, value: { page: visits } }]
      const setQuery = (_: unknown, __: unknown, { page }: { page: unknown[] }) => void (changed = page)
      update({ getAllQueries, setQuery }, args)
      return changed
    }
    backend.waiting.push(apply)
    try {
      return await run(name)(args)
    } finally {
      backend.waiting = backend.waiting.filter((each) => each !== apply)
    }
  }
  return {
    ...(await original<object>()),
    useQuery: (query: FunctionReference<'query'>, args: unknown) => {
      const name = getFunctionName(query)
      backend.asked.push([name, args])
      return name === 'visits:about' ? backend.about : backend.last
    },
    usePaginatedQuery: (query: FunctionReference<'query'>, args: unknown) => {
      backend.asked.push([getFunctionName(query), args])
      const results = backend.waiting.reduce((visits, apply) => apply(visits), backend.visits)
      return { results, status: backend.status, loadMore: backend.loadMore }
    },
    useMutation: (mutation: FunctionReference<'mutation'>) => {
      const name = getFunctionName(mutation)
      return Object.assign(run(name), { withOptimisticUpdate: (update: Update) => optimistic(name, update) })
    },
  }
})

const id = 'u2' as Id<'users'>
const visit = (id: string, date: string, fields: Partial<Visit> = {}): Visit => ({
  id, at: Number(id), date, kind: 'consultation', done: `Opis ${id}`, next: '', isPublic: false, ...fields,
})
const button = (name: string) => screen.getByRole('button', { name })
const pencil = (day: string) => screen.getByRole('button', { name: new RegExp(`^${t('visits.change', { name: day })},`) })
const done = () => screen.getByLabelText(t('visits.done'))
const next = () => screen.getByLabelText(t('visits.forNext'))
const card = (text: string) => screen.getByText(text).closest('li')!
const isOn = (element: HTMLElement, name: string) =>
  within(element).getByRole('button', { name }).getAttribute('aria-pressed') === 'true'
const dialog = () => screen.getByRole('dialog')
const show = () => <ClientVisits clientId={id} />
const answerLater = () => {
  const { promise, resolve } = Promise.withResolvers<null>()
  backend.mutate.mockReturnValueOnce(promise)
  return () => act(async () => resolve(null))
}

beforeEach(() => {
  backend.about = { id, name: 'Marek Lis', firstName: 'Marek' }
  backend.last = undefined
  backend.visits = [
    visit('3', '2020-03-03', { kind: 'massage', isPublic: true, next: 'Sprawdź bark' }),
    visit('1', '2020-02-02'),
    visit('2', '2020-01-01'),
  ]
  backend.status = 'Exhausted'
  backend.waiting = []
  backend.asked = []
  backend.loadMore.mockReset()
  backend.mutate.mockReset().mockResolvedValue(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(async () => await setLanguage('pl'))

describe('the coach’s list', () => {
  it('has the day, the kind, who sees it, what was done and the next time only when there is one', async () => {
    const { rerender } = render(show())
    expect(screen.getByRole('heading', { level: 1, name: 'Wizyty' })).toBeInTheDocument()
    expect(screen.getByText('Marek Lis')).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 }).map(({ textContent }) => textContent)).toEqual([
      '3 marca 2020', '2 lutego 2020', '1 stycznia 2020',
    ])
    expect(card('Opis 3')).toHaveTextContent(/Masaż.*Najnowsza.*Następnym razem: Sprawdź bark/)
    expect(within(card('Opis 3')).getByRole('img', { name: t('visits.onlyYou') })).toBeInTheDocument()
    expect(isOn(card('Opis 3'), t('visits.public'))).toBe(true)
    expect(isOn(card('Opis 1'), t('visits.private'))).toBe(true)
    expect(screen.getAllByText(t('visits.latest'))).toHaveLength(1)
    expect(screen.getAllByText(t('visits.next'))).toHaveLength(1)

    act(() => void setLanguage('en'))
    expect(await screen.findByText('Next time:')).toBeInTheDocument()
    expect(pencil('March 3, 2020')).toBeInTheDocument()

    backend.visits = []
    rerender(show())
    expect(screen.getByText('There are no visits here yet.')).toBeInTheDocument()
  })

  it('saves the switch at once', async () => {
    const { rerender } = render(show())
    const answer = answerLater()
    await userEvent.click(within(card('Opis 1')).getByRole('button', { name: t('visits.public') }))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('visits:update', { id: '1', isPublic: true })
    rerender(show())
    expect(isOn(card('Opis 1'), t('visits.public'))).toBe(true)
    expect(isOn(card('Opis 2'), t('visits.private'))).toBe(true)
    await answer()
    // The one that is on already changes nothing.
    await userEvent.click(within(card('Opis 3')).getByRole('button', { name: t('visits.public') }))
    expect(backend.mutate).toHaveBeenCalledOnce()
  })

  it('puts the switch back and says so when it can’t be saved', async () => {
    render(show())
    backend.mutate.mockRejectedValueOnce(new Error('offline'))
    await userEvent.click(within(card('Opis 3')).getByRole('button', { name: t('visits.private') }))
    expect(within(card('Opis 3')).getByRole('alert')).toHaveTextContent(t('client.failed'))
    expect(isOn(card('Opis 3'), t('visits.public'))).toBe(true)
  })

  it('takes two quick presses in their order, also when the first one fails', async () => {
    for (const first of [null, new Error('offline')]) {
      backend.mutate.mockReset()
      const { rerender, unmount } = render(show())
      const answers = [Promise.withResolvers<null>(), Promise.withResolvers<null>()]
      for (const { promise } of answers) backend.mutate.mockReturnValueOnce(promise)
      const press = (name: string) => userEvent.click(within(card('Opis 1')).getByRole('button', { name }))
      await press(t('visits.public'))
      rerender(show())
      await press(t('visits.private'))
      rerender(show())
      expect(backend.mutate.mock.calls.map(([, { isPublic }]) => isPublic)).toEqual([true, false])
      expect(isOn(card('Opis 1'), t('visits.private'))).toBe(true)
      await act(async () => (first ? answers[0]!.reject(first) : answers[0]!.resolve(null)))
      expect(isOn(card('Opis 1'), t('visits.private'))).toBe(true)
      await act(async () => answers[1]!.resolve(null))
      expect(isOn(card('Opis 1'), t('visits.private'))).toBe(true)
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      unmount()
    }
  })

  it('takes the failure away once the visit is saved in its form', async () => {
    render(show())
    backend.mutate.mockRejectedValueOnce(new Error('offline'))
    await userEvent.click(within(card('Opis 1')).getByRole('button', { name: t('visits.public') }))
    expect(within(card('Opis 1')).getByRole('alert')).toBeInTheDocument()
    await userEvent.click(pencil('2 lutego 2020'))
    await userEvent.click(within(dialog()).getByRole('button', { name: t('visits.public') }))
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('visits:update', { id: '1', isPublic: true })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says on each card that it failed, when two switches pressed at once do', async () => {
    render(show())
    const { promise, reject } = Promise.withResolvers<null>()
    backend.mutate.mockReturnValueOnce(promise).mockReturnValueOnce(promise)
    for (const text of ['Opis 1', 'Opis 2']) {
      await userEvent.click(within(card(text)).getByRole('button', { name: t('visits.public') }))
    }
    await act(async () => reject(new Error('offline')))
    for (const text of ['Opis 1', 'Opis 2']) expect(within(card(text)).getByRole('alert')).toBeInTheDocument()
  })

  it('keeps the failure of the last press when the answer to the one before it comes later', async () => {
    // Convex passes on a success only with the new list, but a failure at once.
    const { rerender } = render(show())
    const answer = answerLater()
    await userEvent.click(within(card('Opis 1')).getByRole('button', { name: t('visits.public') }))
    rerender(show())
    backend.mutate.mockRejectedValueOnce(new Error('offline'))
    await userEvent.click(within(card('Opis 1')).getByRole('button', { name: t('visits.private') }))
    await answer()
    expect(within(card('Opis 1')).getByRole('alert')).toBeInTheDocument()
  })

  it('tells the buttons of two visits on one day apart for a screen reader', () => {
    backend.visits = [visit('2', '2020-03-03', { kind: 'massage' }), visit('1', '2020-03-03')]
    render(show())
    for (const name of ['3 marca 2020, Masaż', '3 marca 2020, Konsultacja']) {
      expect(button(t('visits.change', { name }))).toBeInTheDocument()
      expect(screen.getByRole('group', { name: t('visits.whoOf', { name }) })).toBeInTheDocument()
    }
  })

  it('steps back to the older ones, with the focus on the first of them, for the client too', async () => {
    for (const page of [show, () => <Visits />]) {
      backend.visits = [visit('9', '2020-03-03')]
      backend.status = 'CanLoadMore'
      const { rerender, unmount } = render(page())
      await userEvent.click(button(t('comments.more')))
      expect(backend.loadMore).toHaveBeenLastCalledWith(10)
      backend.visits = [visit('9', '2020-03-03'), visit('8', '2020-03-02')]
      backend.status = 'Exhausted'
      rerender(page())
      expect(card('Opis 8')).toHaveFocus()
      unmount()
    }
  })

  it('says when the person is not their client', () => {
    backend.about = null
    render(show())
    expect(screen.getByText(t('client.notFound'))).toBeInTheDocument()
  })
})

describe('a new visit', () => {
  it('is a private consultation of today until something else is chosen', async () => {
    render(show())
    await userEvent.click(button(t('visits.add')))
    const form = dialog()
    expect(within(form).getByLabelText(t('visits.date'))).toHaveValue(today())
    expect(within(form).getByLabelText(t('visits.date'))).toHaveAttribute('max', today())
    expect(isOn(form, t('visits.kinds.consultation'))).toBe(true)
    expect(isOn(form, t('visits.private'))).toBe(true)
    expect(done()).toHaveAccessibleDescription('Marek nie widzi tej wizyty, dopóki jej nie upublicznisz.')
    expect(next()).toHaveAccessibleDescription(t('visits.nextNote'))
    expect(done()).toBeRequired()
    expect(next()).not.toBeRequired()
    expect(within(form).queryByRole('button', { name: t('visits.remove') })).not.toBeInTheDocument()

    await userEvent.type(done(), 'Bark')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('visits:create', {
      clientId: id, date: today(), kind: 'consultation', done: 'Bark', next: '', isPublic: false,
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps what was typed when it can’t be saved, and says what is missing', async () => {
    render(show())
    await userEvent.click(button(t('visits.add')))
    await userEvent.type(done(), '  ')
    fireEvent.submit(done().closest('form')!)
    expect(screen.getByRole('alert')).toHaveTextContent('Napisz, co zrobiono.')
    expect(backend.mutate).not.toHaveBeenCalled()

    await userEvent.type(done(), 'Plecy')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await userEvent.type(next(), 'Bark')
    await userEvent.click(within(dialog()).getByRole('button', { name: t('visits.kinds.massage') }))
    await userEvent.click(within(dialog()).getByRole('button', { name: t('visits.public') }))
    expect(done()).toHaveAccessibleDescription('Marek widzi tę wizytę i to, co zrobiono.')
    backend.mutate.mockRejectedValueOnce(new Error('offline'))
    await userEvent.click(button(t('client.save')))
    expect(screen.getByRole('alert')).toHaveTextContent(t('client.failed'))
    expect(done()).toHaveValue('  Plecy')
    expect(next()).toHaveValue('Bark')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('visits:create', {
      clientId: id, date: today(), kind: 'massage', done: '  Plecy', next: 'Bark', isPublic: true,
    })
  })

  it('refuses a year typed as 26, and says so when only the server does', async () => {
    render(show())
    await userEvent.click(button(t('visits.add')))
    await userEvent.type(done(), 'Bark')
    const date = screen.getByLabelText(t('visits.date'))
    fireEvent.change(date, { target: { value: '0026-12-01' } })
    expect(date).toBeInvalid()
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).not.toHaveBeenCalled()
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'INVALID_DATE' }))
    fireEvent.submit(done().closest('form')!)
    expect(await screen.findByRole('alert')).toHaveTextContent('Wybierz dzień od roku 2000 do dziś.')
  })

  it('is said to be saved when it is older than those loaded, until it is loaded too', async () => {
    const line = () => screen.queryByText('Zapisano pod datą 5 grudnia 2019.')
    const add = async () => {
      await userEvent.click(button(t('visits.add')))
      await userEvent.type(done(), 'Bark')
      fireEvent.change(screen.getByLabelText(t('visits.date')), { target: { value: '2019-12-05' } })
      backend.mutate.mockResolvedValueOnce('7')
      await userEvent.click(button(t('client.save')))
    }
    const { rerender } = render(show())
    // All are loaded, so it is about to be there.
    await add()
    expect(line()).not.toBeInTheDocument()
    backend.status = 'CanLoadMore'
    await add()
    expect(line()).toHaveAttribute('role', 'status')
    expect(line()).not.toHaveClass('sr-only')
    backend.visits = [...backend.visits, visit('7', '2019-12-05')]
    rerender(show())
    expect(line()).not.toBeInTheDocument()
  })

  it('has words for a client without a name', async () => {
    backend.about = { id, name: null, firstName: null }
    render(show())
    await userEvent.click(button(t('visits.add')))
    expect(done()).toHaveAccessibleDescription(t('visits.privateNoteNoName'))
  })
})

describe('changing a visit', () => {
  it('sends only what was changed, and shows what changes elsewhere meanwhile without losing the typing', async () => {
    const { rerender } = render(show())
    await userEvent.click(pencil('3 marca 2020'))
    expect(isOn(dialog(), t('visits.public'))).toBe(true)
    await userEvent.type(done(), '!')
    // Made private on another device: saving the text must not make it public again.
    backend.visits = [visit('3', '2020-03-03', { done: 'Inny opis', next: 'Kolano' }), visit('1', '2020-02-02')]
    rerender(show())
    expect(done()).toHaveValue('Opis 3!')
    expect(next()).toHaveValue('Kolano')
    expect(isOn(dialog(), t('visits.private'))).toBe(true)
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('visits:update', { id: '3', done: 'Opis 3!' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('keeps the form and its place when the visit is deleted elsewhere, and says so on saving', async () => {
    const { rerender } = render(show())
    await userEvent.click(pencil('2 lutego 2020'))
    await userEvent.type(done(), '!')
    backend.visits = [visit('3', '2020-03-03'), visit('2', '2020-01-01')]
    rerender(show())
    // By its day, though it was written down before the one below it.
    expect(screen.getAllByText(/^Opis \d$/, { selector: 'p' }).map(({ textContent }) => textContent)).toEqual([
      'Opis 3', 'Opis 1', 'Opis 2',
    ])
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'VISIT_NOT_FOUND' }))
    await userEvent.click(button(t('client.save')))
    expect(screen.getByRole('alert')).toHaveTextContent('Ta wizyta została w międzyczasie usunięta.')
    expect(done()).toHaveValue('Opis 1!')
  })

  it('takes no typing while it is saving, and a late answer closes no other form', async () => {
    render(show())
    const answer = answerLater()
    await userEvent.click(pencil('3 marca 2020'))
    await userEvent.type(done(), '!')
    await userEvent.click(button(t('client.save')))
    expect(done()).toBeDisabled()
    await userEvent.click(button(t('client.cancel')))
    await userEvent.click(pencil('2 lutego 2020'))
    await userEvent.type(done(), '?')
    await answer()
    expect(done()).toHaveValue('Opis 1?')
  })

  it('deletes after a second press, says so and moves the focus, also when it was deleted elsewhere', async () => {
    const { rerender } = render(show())
    for (const [day, id, answer] of [
      ['3 marca 2020', '3', null],
      ['2 lutego 2020', '1', new ConvexError({ code: 'VISIT_NOT_FOUND' })],
    ] as const) {
      backend.mutate.mockClear()
      await userEvent.click(pencil(day))
      await userEvent.click(button(t('visits.remove')))
      expect(backend.mutate).not.toHaveBeenCalled()
      expect(screen.getByRole('alert')).toHaveTextContent(t('visits.removeWarning'))
      // The list without it may come before the answer.
      backend.mutate.mockImplementationOnce(async () => {
        backend.visits = (backend.visits as Visit[]).filter((each) => each.id !== id)
        rerender(show())
        if (answer) throw answer
      })
      await userEvent.click(button(t('visits.remove')))
      expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('visits:remove', { id })
      await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
      expect(screen.getByText(t('visits.wasRemoved'))).toHaveAttribute('role', 'status')
      expect(screen.getAllByRole('listitem')[0]).toHaveFocus()
    }
    backend.mutate.mockRejectedValueOnce(new Error('offline'))
    await userEvent.click(pencil('1 stycznia 2020'))
    await userEvent.click(button(t('visits.remove')))
    await userEvent.click(button(t('visits.remove')))
    expect(screen.getByRole('alert')).toHaveTextContent(t('client.failed'))
  })
})

describe('the focus after the form of a visit closes', () => {
  const save = async (date: string) => {
    fireEvent.change(screen.getByLabelText(t('visits.date')), { target: { value: date } })
    await userEvent.click(button(t('client.save')))
  }

  it('stays on its pencil when it moves down, whether the list or the answer comes first', async () => {
    const moved = () => [visit('1', '2020-02-02'), visit('3', '2020-01-15'), visit('2', '2020-01-01')]
    const first = backend.visits
    for (const isListFirst of [true, false]) {
      backend.visits = first
      const { rerender, unmount } = render(show())
      await userEvent.click(pencil('3 marca 2020'))
      if (isListFirst) {
        backend.mutate.mockImplementationOnce(async () => {
          backend.visits = moved()
          rerender(show())
        })
      }
      await save('2020-01-15')
      if (!isListFirst) {
        // As a browser does when the element with the focus moves.
        ;(document.activeElement as HTMLElement).blur()
        backend.visits = moved()
        rerender(show())
      }
      expect(pencil('15 stycznia 2020')).toHaveFocus()
      unmount()
    }
  })

  it('goes to the next visit when it is out of the loaded ones, which is said on the screen', async () => {
    backend.status = 'CanLoadMore'
    const { rerender } = render(show())
    await userEvent.click(pencil('2 lutego 2020'))
    await save('2019-12-05')
    backend.visits = backend.visits.filter((each) => (each as Visit).id !== '1')
    rerender(show())
    expect(card('Opis 2')).toHaveFocus()
    expect(screen.getByText('Zapisano pod datą 5 grudnia 2019.')).toBeInTheDocument()
    await userEvent.click(pencil('3 marca 2020'))
    expect(screen.queryByText(/^Zapisano/)).not.toBeInTheDocument()
  })

  it('goes to the next visit when it was deleted elsewhere', async () => {
    const { rerender } = render(show())
    await userEvent.click(pencil('3 marca 2020'))
    backend.visits = backend.visits.slice(1)
    rerender(show())
    await userEvent.click(button(t('client.cancel')))
    expect(card('Opis 1')).toHaveFocus()
  })

  it('isn’t taken back once the person has moved on', async () => {
    const { rerender } = render(show())
    await userEvent.click(pencil('3 marca 2020'))
    await userEvent.click(button(t('client.cancel')))
    await userEvent.click(document.body)
    backend.visits = backend.visits.slice(1)
    rerender(show())
    expect(document.body).toHaveFocus()
  })
})

describe('the last visit', () => {
  const LAST = { date: '2020-03-03', kind: 'massage', done: 'Rozluźnione plecy' }

  it('leads the coach to all of them, also without any', async () => {
    backend.last = LAST
    const { rerender } = render(<ClientLastVisit clientId={id} />)
    expect(screen.getByText(/Rozluźnione plecy/)).toHaveTextContent('3 marca 2020. Rozluźnione plecy')
    expect(screen.getByText('Masaż')).toBeInTheDocument()
    backend.last = null
    rerender(<ClientLastVisit clientId={id} />)
    expect(screen.getByText(t('visits.none'))).toBeInTheDocument()
    await userEvent.click(button(t('visits.all')))
    expect(window.location.pathname).toBe('/clients/u2/visits')
  })

  it('leads the client to theirs, and isn’t there without a public one', async () => {
    backend.last = LAST
    const { rerender, container } = render(<LastVisit />)
    await userEvent.click(button(t('visits.all')))
    expect(window.location.pathname).toBe('/visits')
    backend.last = null
    rerender(<LastVisit />)
    expect(container).toBeEmptyDOMElement()
    expect(backend.asked.every(([name]) => name === 'visits:myLast')).toBe(true)
  })
})

it('the client only reads, and asks only for what is theirs', () => {
  const only = ({ id, date, kind, done }: Visit) => ({ id, date, kind, done })
  backend.visits = [only(visit('3', '2020-03-03', { kind: 'massage' })), only(visit('1', '2020-02-02'))]
  const { rerender } = render(<Visits />)
  expect(screen.getByRole('heading', { level: 1, name: 'Twoje wizyty' })).toBeInTheDocument()
  expect(screen.getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
    '3 marca 2020MasażNajnowszaOpis 3', '2 lutego 2020KonsultacjaOpis 1',
  ])
  expect(screen.getAllByRole('button').map(({ textContent }) => textContent)).toEqual([t('client.back')])
  backend.visits = []
  rerender(<Visits />)
  expect(screen.getByText(t('visits.none'))).toBeInTheDocument()
  expect(new Set(backend.asked.map(([name]) => name))).toEqual(new Set(['visits:mine']))
})
