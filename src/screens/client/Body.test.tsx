import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../../../convex/_generated/dataModel'
import { BODY_PARTS, type BodyPart } from '../../../convex/model/bodyParts'
import { setLanguage } from '../../i18n'
import { t } from '../../test/t'
import { Body, ClientBody } from './Body'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { HEADER } from '../../test/header'

type Time = 'week' | 'lastWeek' | 'cycle'
const backend = vi.hoisted(() => ({ answers: {} as Record<string, unknown>, asked: [] as unknown[] }))
vi.mock('convex/react', () => ({
  useQuery: (query: FunctionReference<'query'>, args: { time: string }) => {
    const name = getFunctionName(query)
    if (name in HEADER) return HEADER[name]
    backend.asked.push(args)
    return backend.answers[args.time]
  },
}))

const id = 'u2' as Id<'users'>
type Part = { sets: number; before: number | null; exercises: object[] }
const squat = (sets: number) => ({ name: 'Przysiad', training: 'Trening A', sets })
/** What the server answers, with nothing done for the parts left out. */
const answer = (time: Time, parts: Partial<Record<BodyPart, Part>>, { hasCycle = true, hasLast = true, kind = 'simple' } = {}) => ({
  name: 'Marek Lis',
  kind,
  hasLast,
  hasCycle,
  time,
  bodyParts: BODY_PARTS.map((part) => ({
    part,
    ...(parts[part] ?? { sets: 0, before: time === 'cycle' ? null : 0, exercises: [] }),
  })),
})

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const isOn = (name: string | RegExp) => button(name).getAttribute('aria-pressed') === 'true'
const said = () => screen.getByRole('status')
const card = () => screen.getAllByRole('heading', { level: 2 })[0]!.closest('section')!
const list = () => screen.getByRole('heading', { level: 2, name: t('body.every') }).closest('section')!

beforeEach(() => {
  backend.asked = []
  backend.answers = {
    week: answer('week', {
      quads: {
        sets: 5, before: 2,
        exercises: [squat(3), { name: '', missing: 'deleted', training: 'Trening B', sets: 2 }],
      },
      chest: { sets: 1, before: 4, exercises: [{ name: 'Dipy', training: 'Trening B', sets: 1 }] },
    }),
    lastWeek: answer('lastWeek', { glutes: { sets: 22, before: 22, exercises: [squat(22)] } }),
    cycle: answer('cycle', { quads: { sets: 7, before: null, exercises: [squat(7)] } }),
  }
})
afterEach(async () => await setLanguage('pl'))

describe('the body page', () => {
  it('starts on this cycle with the part worked most, its exercises and the cycle before', () => {
    render(<ClientBody clientId={id} />)
    expect(backend.asked[0]).toEqual({ clientId: id, time: 'week' })
    expect(screen.getByRole('heading', { level: 1, name: 'Marek Lis' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ciało' })).toHaveAttribute('aria-current', 'page')
    expect(isOn('Ten cykl')).toBe(true)
    expect(card()).toHaveTextContent('Czworogłowe uda5 serii')
    expect(within(card()).getAllByRole('listitem').map(({ textContent }) => textContent)).toEqual([
      'PrzysiadTrening A3 serie',
      'Ćwiczenie usunięteTrening B2 serie',
    ])
    expect(card()).toHaveTextContent('O 3 więcej niż w poprzednim cyklu')
    expect(screen.getByRole('img')).toHaveAccessibleName('Serie w tym cyklu na partie ciała: Klatka: 1, Czworogłowe uda: 5')
  })

  it('has every part as a button, the most sets first, and the keyboard chooses one', async () => {
    render(<Body clientId={id} />)
    const names = within(list()).getAllByRole('button').map(({ textContent }) => textContent)
    expect(names).toHaveLength(BODY_PARTS.length)
    expect(names.slice(0, 3)).toEqual(['Czworogłowe uda: 5', 'Klatka: 1', 'Szyja: 0'])
    expect(isOn('Czworogłowe uda: 5')).toBe(true)

    button('Klatka: 1').focus()
    await userEvent.keyboard('{Enter}')
    expect(isOn('Klatka: 1')).toBe(true)
    expect(isOn('Czworogłowe uda: 5')).toBe(false)
    expect(card()).toHaveTextContent(/^Klatka1 seriaDipyTrening B1 seriaO 3 mniej niż w poprzednim cyklu$/)
    await userEvent.tab()
    await userEvent.keyboard(' ')
    expect(card()).toHaveTextContent(/^Szyja0 seriiBrak serii w tym czasie\.Tyle samo co w poprzednim cyklu$/)
  })

  it('shows the part tapped on the figure in black, without more places to stop with Tab', () => {
    const { container } = render(<Body clientId={id} />)
    const shapes = () => [...container.querySelectorAll('[role=img] path.fill-action')]
    expect(shapes()).toHaveLength(2)
    // The chest, the only part with 1 to 3 sets.
    fireEvent.click(container.querySelector('[role=img] path.fill-map-1')!)
    expect(card()).toHaveTextContent('Klatka1 seria')
    expect(shapes()).toHaveLength(2)
    expect(container.querySelector('[role=img] [tabindex]')).toBeNull()
  })

  it('keeps the part when the time is switched, and compares only cycles', async () => {
    render(<Body clientId={id} />)
    await userEvent.click(button('Poprzedni cykl'))
    expect(card()).toHaveTextContent('Czworogłowe uda0 serii')
    expect(screen.getByRole('img')).toHaveAccessibleName('Serie na każdą partię ciała: Pośladki: 22')
    await userEvent.click(button('Pośladki: 22'))
    expect(card()).toHaveTextContent(/^Pośladki22 seriePrzysiadTrening A22 serieTyle samo co w poprzednim cyklu$/)
    await userEvent.click(button('Cały plan'))
    expect(card()).toHaveTextContent(/^Pośladki0 seriiBrak serii w tym czasie\.$/)
    await userEvent.click(button('Czworogłowe uda: 7'))
    expect(card()).toHaveTextContent(/^Czworogłowe uda7 seriiPrzysiadTrening A7 serii$/)
  })

  it('never shows numbers under another time while the next ones load', async () => {
    const { cycle } = backend.answers
    backend.answers.cycle = undefined
    const { rerender } = render(<Body clientId={id} />)
    await userEvent.click(button('Cały plan'))
    expect(isOn('Ten cykl')).toBe(true)
    expect(card()).toHaveTextContent('Czworogłowe uda5 serii')
    backend.answers.cycle = cycle
    rerender(<Body clientId={id} />)
    expect(isOn('Cały plan')).toBe(true)
    expect(card()).toHaveTextContent('Czworogłowe uda7 serii')
  })

  it('says a part chosen, and the time once its numbers are there, each once', async () => {
    const { lastWeek } = backend.answers
    backend.answers.lastWeek = undefined
    const { container, rerender } = render(<Body clientId={id} />)
    expect(said()).toBeEmptyDOMElement()
    fireEvent.click(container.querySelector('[role=img] path.fill-map-1')!)
    expect(said()).toHaveTextContent(/^Klatka: 1 seria$/)
    await userEvent.click(button('Czworogłowe uda: 5'))
    expect(said()).toHaveTextContent(/^Czworogłowe uda: 5 serii$/)
    await userEvent.click(button('Poprzedni cykl'))
    expect(said()).toHaveTextContent(/^Czworogłowe uda: 5 serii$/)
    backend.answers.lastWeek = lastWeek
    rerender(<Body clientId={id} />)
    expect(said()).toHaveTextContent(/^Poprzedni cykl\. Czworogłowe uda: 0 serii$/)
  })

  it('says the part that comes first when there was none before', async () => {
    backend.answers.week = answer('week', {})
    render(<Body clientId={id} />)
    await userEvent.click(button('Poprzedni cykl'))
    expect(said()).toHaveTextContent(/^Poprzedni cykl\. Pośladki: 22 serie$/)
  })

  it('is calm with nothing done, where a part can still be chosen, and has no cycle without a plan', async () => {
    backend.answers.week = answer('week', {}, { hasCycle: false, hasLast: false })
    render(<Body clientId={id} />)
    expect(card()).toHaveTextContent(`${t('body.none')}${t('body.noneText')}`)
    expect(card()).not.toHaveClass('bg-signal')
    expect(screen.getByRole('img')).toHaveAccessibleName(t('client.mapEmpty.simple'))
    expect(screen.queryByRole('button', { name: 'Cały plan' })).not.toBeInTheDocument()
    await userEvent.click(button('Łydki: 0'))
    expect(card()).toHaveTextContent('Łydki0 serii')
  })

  it('speaks of weeks in a periodized plan, and offers the one before only when there is one', async () => {
    const quads = { sets: 5, before: 2, exercises: [squat(5)] }
    backend.answers.week = answer('week', { quads }, { kind: 'periodized' })
    const { rerender } = render(<Body clientId={id} />)
    expect(isOn('Ten tydzień')).toBe(true)
    expect(button('Zeszły tydzień')).toBeInTheDocument()
    expect(card()).toHaveTextContent('O 3 więcej niż tydzień wcześniej')
    expect(screen.getByRole('img')).toHaveAccessibleName('Serie w tym tygodniu na partie ciała: Czworogłowe uda: 5')

    backend.answers.week = answer('week', { quads: { ...quads, before: null } }, { hasLast: false })
    rerender(<Body clientId={id} />)
    expect(isOn('Ten cykl')).toBe(true)
    expect(screen.queryByRole('button', { name: 'Poprzedni cykl' })).not.toBeInTheDocument()
    expect(card()).toHaveTextContent(/5 serii$/)
  })

  it('says so when a cycle is too long to count', async () => {
    backend.answers.cycle = { ...answer('cycle', {}), bodyParts: null }
    render(<Body clientId={id} />)
    await userEvent.click(button('Cały plan'))
    expect(screen.getByText(t('body.tooMuch'))).toBeInTheDocument()
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
    await userEvent.click(button('Ten cykl'))
    expect(card()).toHaveTextContent('Czworogłowe uda5 serii')
  })

  it('speaks English', () => {
    act(() => void setLanguage('en'))
    render(<Body clientId={id} />)
    expect(card()).toHaveTextContent(/^Quadriceps5 sets.*3 more than the cycle before$/)
    expect(isOn('This cycle')).toBe(true)
    expect(button('Whole plan')).toBeInTheDocument()
  })

  it('switches to the layers and the planes, which wait for nothing but whose page it is', async () => {
    backend.answers.week = undefined
    history.replaceState(null, '', '/clients/u2/body/points')
    const { rerender } = render(<Body clientId={id} />)
    expect(screen.queryByRole('group', { name: t('muscles.layer') })).not.toBeInTheDocument()
    backend.answers.week = answer('week', {})
    history.replaceState(null, '', '/body')
    act(() => void window.dispatchEvent(new PopStateEvent('popstate')))
    rerender(<Body clientId={id} />)
    await userEvent.click(button('Warstwy'))
    expect(location.pathname).toBe('/body/layers')
    expect(screen.getByRole('group', { name: t('muscles.layer') })).toBeInTheDocument()
    await userEvent.click(button('Taśmy'))
    expect(location.pathname).toBe('/body/planes')
    expect(screen.getByRole('combobox', { name: t('chains.chain') })).toBeInTheDocument()
    await userEvent.click(button('Serie'))
    expect(location.pathname).toBe('/body')
  })

  it('is not there for someone who isn’t the coach’s client', () => {
    backend.answers.week = null
    render(<ClientBody clientId="nope" />)
    expect(screen.getByText(t('client.notFound'))).toBeInTheDocument()
  })
})
