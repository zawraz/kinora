import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { ConvexError } from 'convex/values'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../../../convex/_generated/dataModel'
import type { BodyPlace } from '../../../convex/model/bodyPlaces'
import { MAX_POINTS } from '../../../convex/model/bodyPoints'
import { setLanguage } from '../../i18n'
import { positionOf } from '../../lib/points'
import { setPhone } from '../../test/phone'
import { waitUntilArmed } from '../../test/armed'
import { t } from '../../test/t'
import { Body, ClientBody } from './Body'
import { HEADER } from '../../test/header'

type Point = { id: string; place: BodyPlace; note: string; at: number; isMine: boolean; author: string | null; isAuthorGone?: boolean }
const backend = vi.hoisted(() => ({
  points: undefined as unknown,
  sets: undefined as unknown,
  earlier: [] as unknown[],
  /** Points as they are stored, when that is not what a list has: once closed or deleted. */
  stored: {} as Record<string, unknown>,
  status: 'Exhausted',
  asked: [] as [string, unknown][],
  loadMore: vi.fn(),
  mutate: vi.fn(),
}))
vi.mock('convex/react', () => ({
  useQuery: (query: FunctionReference<'query'>, args: unknown) => {
    const name = getFunctionName(query)
    if (name in HEADER) return HEADER[name]
    backend.asked.push([getFunctionName(query), args])
    if (args === 'skip') return undefined
    if (getFunctionName(query) === 'bodyPoints:byId') {
      const { id } = args as { id: string }
      const { current } = backend.points as { current: { id: string }[] }
      return backend.stored[id] ?? current.find((point) => point.id === id) ?? null
    }
    return getFunctionName(query) === 'body:sets' ? backend.sets : backend.points
  },
  usePaginatedQuery: (_: unknown, args: unknown) =>
    args === 'skip'
      ? { results: [], status: 'LoadingFirstPage', loadMore: backend.loadMore }
      : { results: backend.earlier, status: backend.status, loadMore: backend.loadMore },
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) =>
    backend.mutate(getFunctionName(mutation), args),
}))

const id = 'u2' as Id<'users'>
const at = (year: number, month: number, day: number) => new Date(year, month - 1, day, 12).getTime()
const SHOULDER: BodyPlace = { side: 'front', x: 58, y: 94 }
const KNEE: BodyPlace = { side: 'front', x: 131, y: 308 }
const LOWER_BACK: BodyPlace = { side: 'back', x: 88, y: 176 }
const CURRENT: Point[] = [
  { id: 'p3', place: SHOULDER, note: 'Rwie', at: at(2020, 1, 12), isMine: false, author: 'Marek' },
  { id: 'p2', place: KNEE, note: 'Sztywne', at: at(2020, 1, 8), isMine: false, author: null },
  { id: 'p1', place: LOWER_BACK, note: 'Rozluźnione', at: at(2020, 1, 5), isMine: true, author: 'Jan' },
]
const HIP = {
  id: 'e1', place: { side: 'front', x: 74, y: 206 }, note: 'Po rowerze', at: at(2019, 11, 30), closedAt: at(2019, 12, 20),
  isMine: false, author: 'Marek',
}
const answer = (current = CURRENT, fields: object = {}) => ({
  id, name: 'Marek Lis', firstName: 'Marek', hasCoach: true, current, hasEarlier: false, ...fields,
})

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const dialog = () => screen.getByRole('dialog')
const row = (text: string) => screen.getByText(text).closest('li')!
const now = () => screen.getByRole('heading', { name: t('points.now') }).closest('section')!
const figure = (side: 'front' | 'back') => button(t(`points.addOn.${side}`))
const note = () => screen.getByLabelText(t('points.note'))
const model = () => screen.getByRole('application')
/** A tap at a place, as the browser tells it: jsdom draws nothing, so the figure's box is made up. */
const tap = (element: Element, { x, y }: Pick<BodyPlace, 'x' | 'y'>, off = { x: 0, y: 0 }) =>
  fireEvent.click(element, { clientX: x + off.x, clientY: y + off.y, detail: 1 })
const tapModel = (side: string, place: Pick<BodyPlace, 'x' | 'y'>) =>
  tap(model().querySelector(`[data-side=${side}]`)!, place)
const save = () => userEvent.click(button(t('client.save')))
const page = () => <ClientBody clientId={id} />
const answerLater = () => {
  const { promise, resolve, reject } = Promise.withResolvers<null>()
  backend.mutate.mockReturnValueOnce(promise)
  return { done: () => act(async () => resolve(null)), fail: (error: Error) => act(async () => reject(error)) }
}
/** The dots drawn on a side, each as its number and whether it is black. */
const dots = (inside: Element) =>
  [...inside.querySelectorAll<HTMLElement>('[style]')].map((dot) => [
    dot.textContent, dot.style.left, dot.firstElementChild!.classList.contains('bg-ink'),
  ])

beforeEach(() => {
  backend.points = answer()
  backend.sets = { name: 'Marek Lis', hasCycle: false, time: 'week', bodyParts: [] }
  backend.earlier = []
  backend.stored = {}
  backend.status = 'Exhausted'
  backend.asked = []
  backend.loadMore.mockReset()
  backend.mutate.mockReset().mockResolvedValue(null)
  window.history.replaceState(null, '', '/clients/u2/body/points')
  // One pixel for each of the figure's units.
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ left: 22, top: 4, width: 156, height: 402 } as DOMRect)
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(async () => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  window.history.replaceState(null, '', '/')
  await setLanguage('pl')
})

describe('the switch between sets and points', () => {
  it('opens on the sets, and keeps the choice in the address without a step of its own', async () => {
    for (const [address, show] of [['/clients/u2/body', page], ['/body', () => <Body clientId={id} />]] as const) {
      window.history.replaceState(null, '', address)
      const steps = window.history.length
      const { unmount } = render(show())
      expect(button('Serie')).toHaveAttribute('aria-pressed', 'true')
      expect(backend.asked.at(-1)).toEqual(['bodyPoints:ofClient', 'skip'])
      await userEvent.click(button('Punkty'))
      expect(window.location.pathname).toBe(`${address}/points`)
      expect(now()).toBeInTheDocument()
      await userEvent.click(button('Serie'))
      expect(window.location.pathname).toBe(address)
      expect(window.history.length).toBe(steps)
      unmount()
    }
  })

  it('keeps the header while the points load, and says when the person is not their client', async () => {
    window.history.replaceState(null, '', '/clients/u2/body')
    backend.points = undefined
    const { rerender } = render(page())
    await userEvent.click(button('Punkty'))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Marek Lis')
    expect(screen.getByRole('status')).toHaveTextContent(t('backend.connecting'))
    backend.points = null
    rerender(page())
    expect(screen.getByText(t('client.notFound'))).toBeInTheDocument()
  })
})

describe('the points', () => {
  it('are numbered on the figure and in the list, the newest first, with the day and who added them', async () => {
    render(page())
    expect(within(now()).getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
      '1 Prawy bark Rwie 12 stycznia 2020, dodany przez: Marek',
      '2 Lewe kolano Sztywne 8 stycznia 2020, dodany przez: Bez nazwy',
      '3 Dolny grzbiet, lewa strona Rozluźnione 5 stycznia 2020, dodany przez Ciebie',
    ])
    expect(dots(figure('front'))).toEqual([['1', positionOf(SHOULDER).left, false], ['2', positionOf(KNEE).left, false]])
    expect(dots(figure('back'))).toEqual([['3', positionOf(LOWER_BACK).left, false]])
    expect(screen.getByText('Ty i Marek widzicie te same punkty i możecie zmieniać każdy z nich.')).toBeInTheDocument()
    act(() => void setLanguage('en'))
    expect(row('Right shoulder')).toHaveTextContent('January 12, 2020, by Marek')
    expect(row('Lower back, left')).toHaveTextContent('January 5, 2020, by you')
  })

  it('are the same for the client, who shares them only while there is a coach', () => {
    window.history.replaceState(null, '', '/body/points')
    const { rerender } = render(<Body clientId={id} />)
    expect(screen.getByText(t('points.sharedCoach'))).toBeInTheDocument()
    backend.points = answer([], { hasCoach: false })
    rerender(<Body clientId={id} />)
    expect(screen.queryByText(t('points.sharedCoach'))).not.toBeInTheDocument()
    expect(screen.getByText(t('points.none'))).toBeInTheDocument()
    expect(screen.queryByText(t('points.earlier'))).not.toBeInTheDocument()
  })

  it('open beside the figure from the list or the map, in black, and give the focus back', async () => {
    render(page())
    const opener = within(row('Rwie')).getByRole('button')
    await userEvent.click(opener)
    const card = () => screen.getByRole('region', { name: /Prawy bark/ })
    expect(card()).toHaveFocus()
    expect(card()).toHaveTextContent('Rwie12 stycznia 2020, dodany przez: Marek')
    expect(dots(figure('front')).map(([number, , isOpen]) => [number, isOpen])).toEqual([['1', true], ['2', false]])
    // It is in the card instead of the list; the others keep their numbers.
    expect(within(now()).getAllByRole('listitem').map(({ textContent }) => textContent![0])).toEqual(['2', '3'])
    await userEvent.click(button(t('sheet.close')))
    expect(within(row('Rwie')).getByRole('button')).toHaveFocus()

    tap(figure('back'), LOWER_BACK, { x: 10, y: 10 })
    expect(screen.getByRole('region', { name: /Dolny grzbiet/ })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('leave out the heading of the list while the only one is open beside the figure', async () => {
    backend.points = answer(CURRENT.slice(0, 1))
    const { rerender } = render(page())
    const heading = () => screen.queryByRole('heading', { name: t('points.now') })
    await userEvent.click(within(row('Rwie')).getByRole('button'))
    expect(screen.getByRole('region')).toHaveFocus()
    expect(heading()).not.toBeInTheDocument()
    await userEvent.click(button(t('sheet.close')))
    expect(heading()).toBeInTheDocument()
    expect(within(row('Rwie')).getByRole('button')).toHaveFocus()

    await userEvent.click(within(row('Rwie')).getByRole('button'))
    const { done } = answerLater()
    await userEvent.click(button(t('points.close')))
    backend.points = answer([])
    rerender(page())
    await done()
    expect(now()).toHaveTextContent(t('points.none'))
    expect(now()).toHaveFocus()
  })

  it('close together: the nearest to the tap opens', () => {
    backend.points = answer([CURRENT[0]!, { ...CURRENT[1]!, place: { ...SHOULDER, x: 66 } }])
    render(page())
    tap(figure('front'), { x: 61, y: 94 })
    expect(screen.getByRole('region')).toHaveTextContent('Rwie')
    tap(figure('front'), { x: 63, y: 94 })
    expect(screen.getByRole('region')).toHaveTextContent('Sztywne')
  })

  it('on a phone show one side at a time, with how many are on each, and open in a sheet', async () => {
    setPhone()
    render(page())
    expect(button('Przód (2)')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('button', { name: t('points.addOn.back') })).not.toBeInTheDocument()
    await userEvent.click(button('Tył (1)'))
    expect(dots(figure('back'))).toHaveLength(1)
    await userEvent.click(within(row('Rwie')).getByRole('button'))
    expect(within(dialog()).getByRole('heading', { name: 'Prawy bark' })).toBeInTheDocument()
    expect(dialog()).toHaveTextContent('12 stycznia 2020, dodany przez: Marek')
    // The figure behind it has turned to where the point is.
    expect(button('Przód (2)')).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(button(t('points.change')))
    expect(note()).toHaveValue('Rwie')
    await userEvent.click(button(t('sheet.close')))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('a new point', () => {
  it('starts where the body was tapped, can be moved, and is saved with its note', async () => {
    render(page())
    tap(figure('front'), { x: 30, y: 30 })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    tap(figure('front'), { x: 66, y: 252 })
    expect(within(dialog()).getByRole('heading', { name: 'Nowy punkt: prawe udo, przód' })).toBeInTheDocument()
    expect(dots(model())).toEqual([['4', positionOf({ side: 'front', x: 66, y: 252 }).left, true]])
    await userEvent.type(note(), 'Po biegu')
    tapModel('front', { x: 30, y: 30 })
    expect(dialog()).toHaveAccessibleName('Nowy punkt: prawe udo, przód')
    tapModel('back', { x: 131, y: 340 })
    expect(dialog()).toHaveAccessibleName('Nowy punkt: prawa łydka')
    await save()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('bodyPoints:create', {
      clientId: id, place: { side: 'back', x: 131, y: 340 }, note: 'Po biegu',
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Dodano punkt: Prawa łydka')
  })

  it('can be placed with the keyboard alone', async () => {
    render(page())
    figure('front').focus()
    await userEvent.keyboard('{Enter}')
    expect(dialog()).toHaveAccessibleName('Nowy punkt: brzuch')
    expect(model()).toHaveFocus()
    expect(model()).toHaveAccessibleName(`${t('points.where')}: Brzuch`)
    expect(model()).toHaveAccessibleDescription(t('points.keys'))
    await userEvent.keyboard('{ArrowRight}{ArrowRight}')
    expect(within(dialog()).getByRole('status')).toHaveTextContent('Brzuch, lewa strona')
    await userEvent.tab()
    expect(note()).toHaveFocus()
    // In the note they are only arrows.
    await userEvent.keyboard('Boli{ArrowLeft}')
    await save()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('bodyPoints:create', {
      clientId: id, place: { side: 'front', x: 106, y: 160 }, note: 'Boli',
    })
  })

  it('on a phone turns the figure along with the point', async () => {
    setPhone()
    render(page())
    tap(figure('front'), { x: 172, y: 219 })
    expect(within(dialog()).getByRole('button', { name: 'Przód' })).toHaveAttribute('aria-pressed', 'true')
    for (let i = 0; i < 5; i++) await userEvent.type(model(), '{ArrowRight}', { skipClick: true })
    expect(within(dialog()).getByRole('button', { name: 'Tył' })).toHaveAttribute('aria-pressed', 'true')
    expect(dialog()).toHaveAccessibleName('Nowy punkt: lewa dłoń, tył')
  })

  it('needs a note, and keeps what was typed when it can’t be saved', async () => {
    render(page())
    tap(figure('front'), { x: 66, y: 252 })
    await userEvent.type(note(), '  ')
    fireEvent.submit(note().closest('form')!)
    expect(screen.getByRole('alert')).toHaveTextContent('Napisz notatkę.')
    expect(backend.mutate).not.toHaveBeenCalled()
    await userEvent.type(note(), 'Boli')
    for (const [error, text] of [
      [new Error('offline'), t('client.failed')],
      [new ConvexError({ code: 'TOO_MANY_POINTS' }), t('points.tooMany', { number: MAX_POINTS })],
    ] as const) {
      backend.mutate.mockRejectedValueOnce(error)
      await save()
      expect(screen.getByRole('alert')).toHaveTextContent(text)
      expect(note()).toHaveValue('  Boli')
    }
  })

  it('stays as it is while it is being saved', async () => {
    render(page())
    tap(figure('front'), { x: 66, y: 252 })
    await userEvent.type(note(), 'Boli')
    const { done } = answerLater()
    await save()
    tapModel('back', { x: 131, y: 340 })
    expect(dialog()).toHaveAccessibleName('Nowy punkt: prawe udo, przód')
    expect(note()).toHaveAttribute('readonly')
    await done()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('changing a point', () => {
  const openForm = async (text = 'Rwie') => {
    await userEvent.click(within(row(text)).getByRole('button'))
    await userEvent.click(button(t('points.change')))
  }

  it('sends only what was changed, also for a point of the other one', async () => {
    const { rerender } = render(page())
    await openForm()
    expect(dialog()).toHaveAccessibleName('Prawy bark')
    await userEvent.type(note(), '!')
    // The other one moves it meanwhile: it shows, and stays.
    backend.points = answer(CURRENT.map((each) => (each.id === 'p3' ? { ...each, place: KNEE } : each)))
    rerender(page())
    expect(dialog()).toHaveAccessibleName('Lewe kolano')
    await save()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('bodyPoints:update', {
      id: 'p3', note: 'Rwie!', seen: { place: KNEE, note: 'Rwie' },
    })
    // The card is still open beside the figure.
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('region')).toBeInTheDocument()
  })

  it('doesn’t lose what was typed when the other one closes or deletes the point', async () => {
    const { rerender } = render(page())
    await openForm()
    await userEvent.type(note(), ' bardzo')
    backend.points = answer(CURRENT.slice(1))
    rerender(page())
    expect(note()).toHaveValue('Rwie bardzo')
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'POINT_NOT_FOUND' }))
    await save()
    expect(within(dialog()).getByRole('alert')).toHaveTextContent(t('points.gone'))
    expect(note()).toHaveValue('Rwie bardzo')
    await userEvent.click(within(dialog()).getByRole('button', { name: t('sheet.close') }))
    // Nor does the card go on as if nothing had happened.
    expect(within(screen.getByRole('region')).getByRole('alert')).toHaveTextContent(t('points.left'))
    expect(screen.queryByRole('button', { name: t('points.change') })).not.toBeInTheDocument()
    await userEvent.click(button(t('sheet.close')))
    expect(screen.queryByText('Rwie')).not.toBeInTheDocument()
  })

  it('says that the point is among the earlier ones by now, before and after saving, also on a phone', async () => {
    setPhone()
    const { rerender } = render(page())
    await openForm()
    await userEvent.type(note(), '!')
    expect(within(dialog()).queryByRole('alert')).not.toBeInTheDocument()
    backend.points = answer(CURRENT.slice(1), { hasEarlier: true })
    rerender(page())
    expect(within(dialog()).getByRole('alert')).toHaveTextContent(t('points.left'))
    await save()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('bodyPoints:update', {
      id: 'p3', note: 'Rwie!', seen: { place: SHOULDER, note: 'Rwie' },
    })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Punkt jest teraz wśród wcześniejszych: Prawy bark')
  })

  it('says so too when the other one closes the point while it is being saved', async () => {
    const { rerender } = render(page())
    await openForm()
    await userEvent.type(note(), '!')
    const { done } = answerLater()
    await save()
    backend.points = answer(CURRENT.slice(1), { hasEarlier: true })
    rerender(page())
    await done()
    expect(screen.getByRole('status')).toHaveTextContent('Punkt jest teraz wśród wcześniejszych: Prawy bark')
  })

  it('leaves out what was put back as it was, so that it doesn’t undo a change of the other one', async () => {
    const { rerender } = render(page())
    await openForm()
    await userEvent.type(note(), '!{Backspace} ')
    tapModel('front', KNEE)
    tapModel('front', SHOULDER)
    backend.points = answer(CURRENT.map((each) => (each.id === 'p3' ? { ...each, note: 'Lepiej', place: KNEE } : each)))
    rerender(page())
    await save()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('bodyPoints:update', { id: 'p3', seen: { place: KNEE, note: 'Lepiej' } })
    expect(screen.getByRole('region', { name: /Lewe kolano/ })).toHaveTextContent('Lepiej')
  })

  /** What the other one makes of the first point. */
  const changed = (fields: Partial<Point>) => answer(CURRENT.map((each) => (each.id === 'p3' ? { ...each, ...fields } : each)))

  it('says at once what the other one wrote meanwhile, and only then replaces it', async () => {
    const { rerender } = render(page())
    await openForm()
    await userEvent.type(note(), '!')
    backend.points = changed({ note: 'Rwie przy każdym ruchu' })
    rerender(page())
    expect(within(dialog()).getByRole('alert')).toHaveTextContent('W międzyczasie zmieniono. Notatka: Rwie przy każdym ruchu')
    expect(note()).toHaveValue('Rwie!')
    act(() => void setLanguage('en'))
    expect(within(dialog()).getByRole('alert')).toHaveTextContent('Changed meanwhile. Note: Rwie przy każdym ruchu')
    const { done } = answerLater()
    await save()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('bodyPoints:update', {
      id: 'p3', note: 'Rwie!', seen: { place: SHOULDER, note: 'Rwie przy każdym ruchu' },
    })
    // The change on its way is the one made here.
    backend.points = changed({ note: 'Rwie!' })
    rerender(page())
    expect(within(dialog()).queryByRole('alert')).not.toBeInTheDocument()
    await done()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('says so too when both move it, with the arrows or a tap', async () => {
    for (const how of ['arrows', 'tap']) {
      backend.points = answer()
      backend.mutate.mockClear()
      const { rerender, unmount } = render(page())
      await openForm()
      if (how === 'tap') tapModel('front', { x: 66, y: 252 })
      else {
        model().focus()
        await userEvent.keyboard('{ArrowDown}')
      }
      const place = how === 'tap' ? { side: 'front', x: 66, y: 252 } : { ...SHOULDER, y: 97 }
      backend.points = changed({ place: KNEE })
      rerender(page())
      expect(within(dialog()).getByRole('alert')).toHaveTextContent('W międzyczasie zmieniono. Miejsce: Lewe kolano')
      await save()
      expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('bodyPoints:update', { id: 'p3', place, seen: { place: KNEE, note: 'Rwie' } })
      unmount()
    }
  })

  it('says when it was changed at the last moment, and keeps what was typed', async () => {
    render(page())
    await openForm()
    await userEvent.type(note(), '!')
    backend.mutate.mockRejectedValueOnce(new ConvexError({ code: 'POINT_CHANGED' }))
    await save()
    expect(within(dialog()).getByRole('alert')).toHaveTextContent('Ten punkt właśnie się zmienił. Sprawdź go i zapisz jeszcze raz.')
    expect(note()).toHaveValue('Rwie!')
  })

  it('can bring back what the other one has changed, once that is seen', async () => {
    const { rerender } = render(page())
    await openForm()
    backend.points = changed({ note: 'Lepiej' })
    rerender(page())
    expect(note()).toHaveValue('Lepiej')
    await userEvent.clear(note())
    await userEvent.type(note(), 'Rwie')
    await save()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('bodyPoints:update', {
      id: 'p3', note: 'Rwie', seen: { place: SHOULDER, note: 'Lepiej' },
    })
  })

  it('follows a point that was changed and closed at once, which its list no longer has', async () => {
    const { rerender } = render(page())
    await openForm()
    await userEvent.type(note(), '!')
    backend.points = answer(CURRENT.slice(1), { hasEarlier: true })
    backend.stored = { p3: { place: SHOULDER, note: 'Lepiej' } }
    rerender(page())
    expect(within(dialog()).getByText(/Notatka: Lepiej/)).toBeInTheDocument()
    expect(within(dialog()).getByText(t('points.left'))).toBeInTheDocument()
    // Deleted after that: what was seen last stays.
    backend.stored = {}
    rerender(page())
    expect(within(dialog()).getByText(/Notatka: Lepiej/)).toBeInTheDocument()
    await save()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('bodyPoints:update', {
      id: 'p3', note: 'Rwie!', seen: { place: SHOULDER, note: 'Lepiej' },
    })
  })

  it('deletes it after a question, and moves the focus to the next one', async () => {
    const { rerender } = render(page())
    await openForm()
    await userEvent.click(button(t('points.remove')))
    expect(backend.mutate).not.toHaveBeenCalled()
    expect(within(dialog()).getByText(t('points.removeWarning'))).toBeInTheDocument()
    const { done } = answerLater()
    waitUntilArmed()
    await userEvent.click(button(t('points.remove')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('bodyPoints:remove', { id: 'p3' })
    backend.points = answer(CURRENT.slice(1))
    rerender(page())
    await done()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(screen.queryByRole('region')).not.toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(t('points.wasRemoved'))
    expect(row('Sztywne')).toHaveFocus()
  })

  it('closes the card of a deleted one also when React renders only after everything is done, as in a browser', async () => {
    for (const isPhone of [false, true]) {
      backend.points = answer()
      if (isPhone) setPhone()
      const { rerender, unmount } = render(page())
      await openForm()
      await userEvent.click(button(t('points.remove')))
      const { promise, resolve } = Promise.withResolvers<null>()
      backend.mutate.mockReturnValueOnce(promise)
      waitUntilArmed()
      await userEvent.click(button(t('points.remove')))
      backend.points = answer(CURRENT.slice(1))
      rerender(page())
      // `act` would render between the steps that follow the answer.
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false)
      resolve(null)
      await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(t('points.wasRemoved')))
      vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.queryByRole('region')).not.toBeInTheDocument()
      expect(dots(figure('front')).map(([number]) => number)).toEqual(['1'])
      expect(row('Sztywne')).toHaveFocus()
      unmount()
    }
  })
})

describe('a point that is no longer current', () => {
  it('leaves the map, and the focus goes to the next one', async () => {
    for (const isPhone of [false, true]) {
      backend.points = answer()
      backend.mutate.mockClear()
      if (isPhone) setPhone()
      const { rerender, unmount } = render(page())
      await userEvent.click(within(row('Rwie')).getByRole('button'))
      const { done } = answerLater()
      await userEvent.click(button(t('points.close')))
      expect(button(t('points.close'))).toBeDisabled()
      expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('bodyPoints:close', { id: 'p3' })
      backend.points = answer(CURRENT.slice(1))
      rerender(page())
      // The answer is on its way: not taken for a change made elsewhere.
      expect(screen.queryByRole('alert')).not.toBeInTheDocument()
      await done()
      expect(screen.queryByText('Rwie')).not.toBeInTheDocument()
      expect(screen.getByRole('status')).toHaveTextContent('Już nieaktualny: Prawy bark')
      expect(row('Sztywne')).toHaveFocus()
      unmount()
    }
  })

  it('stays when it can’t be saved, which is said also once its card is closed', async () => {
    render(page())
    await userEvent.click(within(row('Rwie')).getByRole('button'))
    const { fail } = answerLater()
    await userEvent.click(button(t('points.close')))
    await userEvent.click(button(t('sheet.close')))
    await fail(new Error('offline'))
    expect(within(row('Rwie')).getByRole('alert')).toHaveTextContent(t('client.failed'))
    await userEvent.click(within(row('Rwie')).getByRole('button'))
    expect(screen.getAllByRole('alert')).toHaveLength(1)
    expect(within(screen.getByRole('region')).getByRole('alert')).toBeInTheDocument()
  })

  it('can be opened and marked again as a new point, with its place and its note', async () => {
    backend.points = answer(CURRENT, { hasEarlier: true })
    backend.earlier = [HIP]
    render(page())
    expect(row('Po rowerze').textContent!.replaceAll(/\s/g, ' ')).toMatch(
      /^ ?Prawe biodro, przód Po rowerze 30 listopada ?– ?20 grudnia 2019$/,
    )
    await userEvent.click(within(row('Po rowerze')).getByRole('button'))
    expect(dialog()).toHaveAccessibleName('Prawe biodro, przód')
    expect(dialog()).toHaveTextContent('dodany przez: Marek')
    expect(screen.getByRole('img')).toHaveAccessibleName(`${t('points.where')}: Prawe biodro, przód`)
    expect(dots(screen.getByRole('img'))).toEqual([['', positionOf(HIP.place as BodyPlace).left, true]])

    await userEvent.click(button(t('points.again')))
    expect(backend.mutate).not.toHaveBeenCalled()
    expect(dialog()).toHaveAccessibleName('Nowy punkt: prawe biodro, przód')
    await userEvent.type(note(), ' znowu')
    await save()
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('bodyPoints:create', {
      clientId: id, place: HIP.place, note: 'Po rowerze znowu',
    })
    expect(row('Po rowerze')).toBeInTheDocument()
  })

  it('can be deleted after a question, and the focus goes to the next one, or to the map’s points', async () => {
    const NECK = { ...HIP, id: 'e2', note: 'Krzywo spałem', place: { side: 'front', x: 105, y: 58 }, closedAt: at(2019, 12, 1) }
    for (const isPhone of [false, true]) {
      if (isPhone) setPhone()
      for (const last of [false, true]) {
        backend.mutate.mockClear()
        backend.points = answer(CURRENT, { hasEarlier: true })
        backend.earlier = last ? [HIP] : [HIP, NECK]
        const { rerender, unmount } = render(page())
        // Its card may be all there is above the earlier ones.
        if (last) await userEvent.click(within(row('Rwie')).getByRole('button'))
        if (last && isPhone) await userEvent.click(button(t('sheet.close')))
        await userEvent.click(within(row('Po rowerze')).getByRole('button'))
        await userEvent.click(button(t('points.remove')))
        expect(backend.mutate).not.toHaveBeenCalled()
        expect(within(dialog()).getByText('Naciśnij ponownie, aby trwale usunąć ten wcześniejszy punkt.')).toBeInTheDocument()
        const { promise, resolve } = Promise.withResolvers<null>()
        backend.mutate.mockReturnValueOnce(promise)
        waitUntilArmed()
        await userEvent.click(button(t('points.remove')))
        expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('bodyPoints:remove', { id: 'e1' })
        const current = last ? CURRENT.slice(0, 1) : CURRENT
        backend.points = answer(current, { hasEarlier: !last })
        backend.earlier = last ? [] : [NECK]
        rerender(page())
        // On its way: not taken for a change made elsewhere.
        expect(within(dialog()).queryByText(t('points.gone'))).not.toBeInTheDocument()
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', false)
        resolve(null)
        await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(t('points.wasRemoved')))
        vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
        expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
        expect(screen.queryByText('Po rowerze')).not.toBeInTheDocument()
        if (last) {
          expect(screen.queryByRole('heading', { name: t('points.earlier') })).not.toBeInTheDocument()
          expect(document.activeElement).toHaveTextContent('Rwie')
          expect(document.activeElement).not.toBe(document.body)
        } else expect(row('Krzywo spałem')).toHaveFocus()
        unmount()
      }
    }
  })

  it('stays when it can’t be deleted, which is said', async () => {
    backend.points = answer(CURRENT, { hasEarlier: true })
    backend.earlier = [HIP]
    render(page())
    await userEvent.click(within(row('Po rowerze')).getByRole('button'))
    backend.mutate.mockRejectedValueOnce(new Error('offline'))
    await userEvent.click(button(t('points.remove')))
    waitUntilArmed()
    await userEvent.click(button(t('points.remove')))
    expect(within(dialog()).getByText(t('client.failed'))).toBeInTheDocument()
    await userEvent.click(button(t('sheet.close')))
    expect(within(row('Po rowerze')).getByRole('button')).toHaveFocus()
  })

  it('stays open when the other one deletes it, says so, and can still be marked again', async () => {
    backend.points = answer(CURRENT, { hasEarlier: true })
    backend.earlier = [HIP]
    const { rerender } = render(page())
    await userEvent.click(within(row('Po rowerze')).getByRole('button'))
    backend.points = answer()
    backend.earlier = []
    rerender(page())
    expect(within(dialog()).getByRole('alert')).toHaveTextContent(t('points.gone'))
    expect(screen.queryByRole('button', { name: t('points.remove') })).not.toBeInTheDocument()
    await userEvent.click(button(t('points.again')))
    expect(note()).toHaveValue('Po rowerze')
    await userEvent.click(button(t('sheet.close')))
    expect(screen.queryByText(t('points.earlier'))).not.toBeInTheDocument()
  })

  it('brings the next ones by itself when all that came are gone', () => {
    backend.points = answer(CURRENT, { hasEarlier: true })
    backend.status = 'CanLoadMore'
    render(page())
    expect(backend.loadMore).toHaveBeenCalledExactlyOnceWith(10)
  })

  it('comes a few at a time', async () => {
    backend.points = answer(CURRENT, { hasEarlier: true })
    backend.earlier = [HIP]
    backend.status = 'CanLoadMore'
    render(page())
    await userEvent.click(button(t('comments.more')))
    expect(backend.loadMore).toHaveBeenCalledExactlyOnceWith(10)
  })
})

it('says that a coach who has deleted their account is a former one, also in an earlier point', async () => {
  const gone = { author: null, isAuthorGone: true }
  backend.points = answer([{ ...CURRENT[0]!, ...gone }], { hasEarlier: true })
  backend.earlier = [{ ...HIP, ...gone }]
  render(page())
  expect(row('Rwie')).toHaveTextContent('dodany przez: Były trener')
  await userEvent.click(within(row('Po rowerze')).getByRole('button'))
  expect(dialog()).toHaveTextContent('dodany przez: Były trener')
})
