import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Id } from '../../../convex/_generated/dataModel'
import { setPhone } from '../../test/phone'
import { t } from '../../test/t'
import { ClientReport } from './ClientReport'
import { EarlierReports } from './EarlierReports'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { HEADER } from '../../test/header'

const backend = vi.hoisted(() => ({ page: undefined as unknown }))
vi.mock('convex/react', () => ({ 
  useQuery: (query: FunctionReference<'query'>) => {
    const name = getFunctionName(query)
    return name in HEADER ? HEADER[name] : backend.page
  },
}))

const ANSWERS = {
  wellbeing: 'good', recovery: 'mostly', sleepDuration: 7, sleepQuality: 'deep', diet: 'smallDeviations', water: 2, digestion: 'fine',
}
const report = (weekStart: string, sentOn: string, changes: object = {}, rest: object = {}) => ({
  weekStart, sentOn, sentAt: Date.parse(`${sentOn}T18:15:00Z`), answers: { ...ANSWERS, ...changes }, digestionDetails: null, remark: null, ...rest,
})
const FIRST = report('2026-10-05', '2026-10-11', {}, { remark: 'Pierwszy' })
const BEFORE = report('2026-12-28', '2027-01-03', {}, { remark: 'Sylwester' })
const NEWEST = report(
  '2027-01-04', '2027-01-10', { wellbeing: 'soSo', diet: 'fullDiet', digestion: 'someTrouble' }, { digestionDetails: 'Wzdęcia', remark: 'Mało snu' },
)

const block = (name: string) => screen.getByRole('heading', { level: 3, name: new RegExp(`^${name}`) }).closest('li')!
// The language is set only once the tests start.
let wellbeing: string, recovery: string, diet: string, digestion: string, worse: string, better: string
const show = () => render(<ClientReport clientId="u2" />)

beforeEach(() => {
  const names = ['wellbeing', 'recovery', 'diet', 'digestion'] as const
  ;[wellbeing, recovery, diet, digestion] = names.map((name) => t(`report.names.${name}`)) as [string, string, string, string]
  ;[worse, better] = [t('report.worse'), t('report.better')]
  backend.page = { name: 'Marek', reports: [FIRST, BEFORE, NEWEST] }
})
afterEach(() => vi.unstubAllGlobals())

it('compares the newest report with the week before, what got worse at the top', () => {
  show()
  const summary = screen.getByText(t('report.areWorse', { count: 2 })).closest('p')!
  expect(summary).toHaveTextContent(`${wellbeing.toLowerCase()} i ${digestion.toLowerCase()}`)
  expect(within(block(wellbeing)).getByText(worse)).toBeInTheDocument()
  expect(block(wellbeing)).toHaveTextContent(`${t('report.before')} ${t('report.choices.good')}`)
  expect(within(block(diet)).getByText(better)).toBeInTheDocument()
  expect(block(recovery)).not.toHaveTextContent(new RegExp(`${worse}|${better}`))
  expect(block(digestion)).toHaveTextContent('Wzdęcia')
  expect(screen.getByText('Mało snu')).toBeInTheDocument()
  // Eight weeks at most, so not the one from October.
  expect(within(block(recovery)).getByRole('img').querySelectorAll('[data-dot]')).toHaveLength(2)
  expect(within(block(recovery)).getByText('3 sty')).toBeInTheDocument()
  expect(within(block(recovery)).getByText('10 sty')).toBeInTheDocument()
})

it('opens earlier weeks, says when one has no report, and compares nothing without the week before', async () => {
  show()
  const earlier = screen.getByRole('button', { name: t('report.weekBefore') })
  expect(screen.getByRole('button', { name: t('report.weekAfter') })).toBeDisabled()
  await userEvent.click(earlier)
  expect(screen.getByText('Sylwester')).toBeInTheDocument()
  expect(screen.queryByText(worse)).not.toBeInTheDocument()
  expect(screen.queryByText(t('report.before'))).not.toBeInTheDocument()
  await userEvent.click(earlier)
  expect(screen.getByText(t('report.noneThisWeek'))).toBeInTheDocument()
  for (let week = 0; week < 11; week++) await userEvent.click(earlier)
  expect(screen.getByText('Pierwszy')).toBeInTheDocument()
  expect(earlier).toBeDisabled()
})

it('starts folded on a phone, with the answers and badges in sight and one block open across topics', async () => {
  setPhone()
  show()
  const button = (name: string) => screen.getByRole('button', { name: new RegExp(`^${name}`) })
  expect(screen.queryByRole('img')).not.toBeInTheDocument()
  expect(button(wellbeing)).toHaveTextContent(t('report.choices.soSo'))
  expect(button(wellbeing)).toHaveTextContent(worse)
  await userEvent.click(button(wellbeing))
  await userEvent.click(button(diet))
  expect(button(wellbeing)).toHaveAttribute('aria-expanded', 'false')
  expect(button(diet)).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getAllByRole('img')).toHaveLength(1)
})

it('says so when there are no reports, or no such client', () => {
  backend.page = { name: 'Marek', reports: [] }
  const { unmount } = show()
  expect(screen.getByText(t('report.none'))).toBeInTheDocument()
  unmount()
  backend.page = null
  show()
  expect(screen.getByText(t('client.notFound'))).toBeInTheDocument()
})

it('gives a client all their weeks on one graph each, compared with nothing', async () => {
  const more = ['2026-10-12', '2026-10-19'].map((week) => report(week, week, {}, { remark: `Tydzień ${week}` }))
  backend.page = { name: 'Marek', reports: [FIRST, ...more, BEFORE, NEWEST] }
  render(<EarlierReports clientId={'u2' as Id<'users'>} />)
  const graphs = screen.getAllByRole('img')
  expect(graphs).toHaveLength(7)
  expect(graphs[0]!.querySelectorAll('[data-dot]')).toHaveLength(5)
  expect(graphs[0]!.querySelectorAll('line')).toHaveLength(3)
  expect(screen.queryByText(worse)).not.toBeInTheDocument()
  expect(screen.queryByText(better)).not.toBeInTheDocument()
  const comments = () => within(screen.getByRole('heading', { name: t('report.comments') }).closest('section')!).getAllByRole('listitem')
  expect(comments()).toHaveLength(3)
  expect(comments()[0]).toHaveTextContent(t('report.digestionWas', { text: 'Wzdęcia' }))
  await userEvent.click(screen.getByRole('button', { name: t('comments.moreLeft', { number: 2 }) }))
  expect(comments()).toHaveLength(5)
})

it('keeps the latest answer in sight on a client’s phone, folded or open', async () => {
  setPhone()
  render(<EarlierReports clientId={'u2' as Id<'users'>} />)
  const button = screen.getByRole('button', { name: new RegExp(`^${wellbeing}`) })
  expect(button).toHaveTextContent(t('report.choices.soSo'))
  await userEvent.click(button)
  expect(button).toHaveTextContent(t('report.choices.soSo'))
  expect(screen.getAllByRole('img')).toHaveLength(1)
})
