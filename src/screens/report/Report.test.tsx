import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { ConvexError } from 'convex/values'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Id } from '../../../convex/_generated/dataModel'
import { t } from '../../test/t'
import { WeekAndBody } from '../WeekAndBody'
import { Report } from './Report'

const backend = vi.hoisted(() => ({ mine: undefined as unknown, coach: null as unknown, save: vi.fn() }))
vi.mock('convex/react', () => ({
  useQuery: (query: FunctionReference<'query'>, args: unknown) =>
    args === 'skip' ? undefined : getFunctionName(query) === 'reports:mine' ? backend.mine : backend.coach,
  useMutation: () => backend.save,
}))

const ANSWERS = {
  wellbeing: 'good', recovery: 'mostly', sleepDuration: 7, sleepQuality: 'deep', diet: 'fullDiet', water: 2, digestion: 'fine',
}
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
  await waitFor(() => expect(window.location.pathname).toBe('/'))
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

it('is due on the main screen until it is sent or its time is over, and only with a coach', async () => {
  const due = () => screen.queryByText(t('report.due'))
  const { rerender } = render(<WeekAndBody hasCoach />)
  expect(due()).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: new RegExp(t('report.title')) }))
  expect(window.location.pathname).toBe('/report')

  rerender(<WeekAndBody hasCoach={false} />)
  expect(due()).not.toBeInTheDocument()
  backend.mine = { report: { answers: ANSWERS, digestionDetails: null, remark: null }, last: null }
  rerender(<WeekAndBody hasCoach />)
  expect(due()).not.toBeInTheDocument()
  backend.mine = { report: null, last: null }
  at('2027-01-14T00:00')
  // The app was open over midnight.
  fireEvent(document, new Event('visibilitychange'))
  expect(due()).not.toBeInTheDocument()
})
