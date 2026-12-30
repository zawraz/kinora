import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { ConvexError } from 'convex/values'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../../../convex/_generated/dataModel'
import { t } from '../../test/t'
import { EarlierReports } from './EarlierReports'
import { Report } from './Report'

const backend = vi.hoisted(() => ({ mine: undefined as unknown, coach: null as unknown, save: vi.fn() }))
vi.mock('convex/react', () => ({
  useQuery: (query: FunctionReference<'query'>, args: unknown) => {
    const name = getFunctionName(query)
    if (args === 'skip') return undefined
    if (name === 'reports:ofClient') return { name: null, reports: [] }
    return name === 'reports:mine' ? backend.mine : backend.coach
  },
  useMutation: () => backend.save,
}))

const ANSWERS = {
  wellbeing: 'good', recovery: 'mostly', sleepDuration: 7, sleepQuality: 'deep', diet: 'fullDiet', water: 2, digestion: 'fine',
}
const CLIENT = 'u2' as Id<'users'>
let person = 0
/** Each test has a client of its own, as an unsent report is kept. */
const show = () => render(<Report clientId={`client${person}` as Id<'users'>} />)
const button = (name: string) => screen.getByRole('button', { name })
const press = (...names: string[]) => names.reduce((before, name) => before.then(() => userEvent.click(button(name))), Promise.resolve())
// The language is set only once the tests start.
let next: string, good: string, mostly: string, deep: string, fullDiet: string, fine: string, some: string
const at = (time: string) => vi.setSystemTime(new Date(time))

beforeEach(() => {
  next = t('report.next')
  const choices = ['good', 'mostly', 'deep', 'fullDiet', 'fine', 'someTrouble'] as const
  ;[good, mostly, deep, fullDiet, fine, some] = choices.map((choice) => t(`report.choices.${choice}`)) as [string, string, string, string, string, string]
  vi.useFakeTimers({ toFake: ['Date'] })
  at('2027-01-10T19:15')
  person++
  backend.mine = { report: null, last: null }
  backend.coach = { name: 'Jan' }
  backend.save.mockReset().mockResolvedValue(null)
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.stubGlobal('scrollTo', () => {})
  window.history.replaceState(null, '', '/report')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('goes on only when a card is answered, back again, and sends it all', async () => {
  show()
  expect(button(next)).toBeDisabled()
  expect(screen.queryAllByRole('button', { pressed: true })).toHaveLength(0)
  await press(good)
  expect(button(next)).toBeDisabled()
  await press(mostly, next)

  expect(screen.getByRole('heading', { name: t('report.topics.sleep') })).toHaveFocus()
  await press(deep)
  // The first report's ruler is empty and has to be set.
  expect(button(next)).toBeDisabled()
  const sleep = screen.getByRole('spinbutton', { name: t('report.questions.sleepDuration') })
  expect(sleep).toHaveValue(null)
  fireEvent.change(sleep, { target: { value: '7.5' } })
  await press(next, t('report.previous'))
  expect(screen.getByRole('spinbutton')).toHaveValue(7.5)
  expect(button(deep)).toHaveAttribute('aria-pressed', 'true')

  await press(next, fullDiet, fine)
  expect(screen.queryByLabelText(t('report.details'))).not.toBeInTheDocument()
  await press(some)
  await userEvent.type(screen.getByLabelText(t('report.details')), 'Wzdęcia')
  expect(button(next)).toBeDisabled()
  fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '2' } })
  await press(next)
  await userEvent.type(screen.getByLabelText(t('report.remark')), 'Mało snu')
  await press(t('report.send'))

  expect(backend.save).toHaveBeenCalledWith({
    weekStart: '2027-01-04',
    utcOffset: 0 - new Date().getTimezoneOffset(),
    answers: { ...ANSWERS, sleepDuration: 7.5, digestion: 'someTrouble' },
    digestionDetails: 'Wzdęcia',
    remark: 'Mało snu',
  })
  await waitFor(() => expect(window.location.pathname).toBe('/report/earlier'))
})

it('starts the rulers at the last numbers, without the last choices, and keeps what is not sent yet', async () => {
  backend.mine = { report: null, last: { sleepDuration: 6.5, water: 1.5 } }
  const { unmount } = show()
  await press(good, mostly, next)
  expect(screen.getByRole('spinbutton')).toHaveValue(6.5)
  expect(screen.queryAllByRole('button', { pressed: true })).toHaveLength(0)
  expect(screen.queryByText(t('workout.lastTime'))).not.toBeInTheDocument()
  unmount()
  show()
  expect(screen.getByRole('heading', { name: t('report.topics.sleep') })).toBeInTheDocument()
})

it('opens a sent report as it is, to correct it', () => {
  backend.mine = { report: { answers: ANSWERS, digestionDetails: null, remark: null }, last: null }
  show()
  expect(button(good)).toHaveAttribute('aria-pressed', 'true')
  expect(button(next)).toBeEnabled()
})

it('is closed from Thursday to Saturday, also when only the server knows', async () => {
  backend.mine = { report: { answers: ANSWERS, digestionDetails: null, remark: null }, last: null }
  backend.save.mockRejectedValue(new ConvexError({ code: 'REPORT_CLOSED' }))
  const { unmount } = show()
  await press(next, next, next, t('report.send'))
  expect(await screen.findByRole('alert')).toHaveTextContent(t('report.closed'))
  expect(window.location.pathname).toBe('/report')
  unmount()
  at('2027-01-14T00:00')
  show()
  expect(screen.getByText(t('report.closed'))).toBeInTheDocument()
  expect(button(t('report.earlier'))).toBeInTheDocument()
})

it('is due among the client’s reports until it is sent or its time is over, and only with a coach', async () => {
  const due = () => screen.queryByText(t('report.isDue'))
  const page = <EarlierReports clientId={CLIENT} />
  const { rerender } = render(page)
  expect(due()).toBeInTheDocument()
  expect(button(`${t('area.report')}, ${t('report.isDue')}`)).toHaveTextContent('1')
  await press(t('report.fillIn'))
  expect(window.location.pathname).toBe('/report')

  backend.coach = null
  rerender(<EarlierReports clientId={CLIENT} />)
  expect(due()).not.toBeInTheDocument()
  expect(button(t('area.report'))).toBeInTheDocument()
  backend.coach = { name: 'Jan' }
  backend.mine = { report: { answers: ANSWERS, digestionDetails: null, remark: null }, last: null }
  rerender(<EarlierReports clientId={CLIENT} />)
  expect(due()).not.toBeInTheDocument()
  // What was sent can still be changed.
  expect(screen.getByText(t('report.isSent'))).toBeInTheDocument()
  expect(button(t('report.change'))).toBeInTheDocument()
  backend.mine = { report: null, last: null }
  at('2027-01-14T00:00')
  // The app was open over midnight.
  fireEvent(document, new Event('visibilitychange'))
  expect(due()).not.toBeInTheDocument()
  expect(screen.queryByText(t('report.isSent'))).not.toBeInTheDocument()
})

it('offers the answers in the order of the ticket', async () => {
  backend.mine = { report: { answers: ANSWERS, digestionDetails: null, remark: null }, last: null }
  show()
  const offered = (name: 'wellbeing' | 'recovery' | 'sleepQuality' | 'diet' | 'digestion') =>
    within(screen.getByRole('group', { name: t(`report.questions.${name}`) }))
      .getAllByRole('button')
      .map(({ textContent }) => textContent)
  expect(offered('wellbeing')).toEqual(['Złe', 'Takie sobie', 'Dobre', 'Świetne'])
  expect(offered('recovery')).toEqual(['Wcale', 'Częściowo', 'W większości', 'W pełni'])
  await press(next)
  expect(offered('sleepQuality')).toEqual(['Głęboki sen', 'Kilka pobudek w nocy', 'Bezsenność'])
  await press(next)
  expect(offered('diet')).toEqual(['100%', 'Małe odstępstwa', 'Duże odstępstwa'])
  expect(offered('digestion')).toEqual(['W porządku', 'Drobne problemy', 'Duże problemy'])
})

describe('while a report is being sent', () => {
  let finish: (failed?: Error) => void
  const startSending = async () => {
    backend.mine = { report: { answers: ANSWERS, digestionDetails: null, remark: null }, last: null }
    backend.save.mockReturnValue(
      new Promise((resolve, reject) => {
        finish = (failed) => (failed ? reject(failed) : resolve(null))
      }),
    )
    const screens = show()
    await press(next, next, next)
    await userEvent.type(screen.getByLabelText(t('report.remark')), 'Mało snu')
    await press(t('report.send'))
    return screens
  }

  it('nothing in it can change, until it fails', async () => {
    await startSending()
    expect(screen.getByLabelText(t('report.remark'))).toBeDisabled()
    expect(button(t('report.previous'))).toBeDisabled()
    for (const step of within(screen.getByRole('navigation')).getAllByRole('button')) expect(step).toBeDisabled()
    await act(async () => finish(new Error('offline')))
    expect(screen.getByRole('alert')).toHaveTextContent(t('client.failed'))
    expect(screen.getByLabelText(t('report.remark'))).toBeEnabled()
    expect(screen.getByLabelText(t('report.remark'))).toHaveValue('Mało snu')
  })

  it('goes back to the reports also when its own news comes before the answer', async () => {
    const { rerender } = await startSending()
    backend.mine = { report: { answers: ANSWERS, digestionDetails: null, remark: 'Mało snu' }, last: null }
    rerender(<Report clientId={`client${person}` as Id<'users'>} />)
    expect(screen.getByLabelText(t('report.remark'))).toBeDisabled()
    await act(async () => finish())
    expect(window.location.pathname).toBe('/report/earlier')
  })

  it('doesn’t pull anyone home who has left', async () => {
    const { unmount } = await startSending()
    unmount()
    window.history.replaceState(null, '', '/report/earlier')
    await act(async () => finish())
    expect(window.location.pathname).toBe('/report/earlier')
  })
})

it('drops what was not sent when a newer report came from another device', async () => {
  const { unmount } = show()
  await press(good, mostly, next)
  unmount()
  backend.mine = { report: { answers: { ...ANSWERS, wellbeing: 'bad' }, digestionDetails: null, remark: null }, last: null }
  const { rerender } = show()
  const chosen = () => screen.getAllByRole('button', { pressed: true }).map(({ textContent }) => textContent)
  expect(chosen()).toEqual(['Złe', mostly])
  // Also while it is open here.
  await press(good)
  backend.mine = { report: { answers: { ...ANSWERS, wellbeing: 'great' }, digestionDetails: null, remark: null }, last: null }
  rerender(<Report clientId={`client${person}` as Id<'users'>} />)
  expect(chosen()).toEqual(['Świetne', mostly])
})
