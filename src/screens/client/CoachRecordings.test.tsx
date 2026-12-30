import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BODY_PARTS } from '../../../convex/model/bodyParts'
import { formatDayOf } from '../../lib/recordings'
import { recordingsPath } from '../../lib/path'
import { setPhone } from '../../test/phone'
import { t } from '../../test/t'
import { setVideos } from '../../test/video'
import { Client } from './Client'

const backend = vi.hoisted(() => ({ queries: {} as Record<string, unknown>, asked: {} as Record<string, unknown>, mutate: vi.fn() }))
vi.mock('convex/react', () => ({
  useQuery: (query: FunctionReference<'query'>, args: unknown) => {
    const name = getFunctionName(query)
    if (args !== 'skip') backend.asked[name] = args
    return args === 'skip' ? undefined : backend.queries[name]
  },
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))

const DAY = 24 * 60 * 60 * 1000
const exercise = (id: string, name: string, fields: object = {}) => ({
  id, name, sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts: [], results: [], done: null,
  hasComments: false, hasNewRecording: false, ...fields,
})
const recording = (id: string, daysAgo: number, fields: object = {}) => ({
  id, at: Date.now() - daysAgo * DAY, until: Date.now() + (30 - daysAgo) * DAY,
  seconds: 24, url: `https://files.test/${id}`, isNew: false, question: null, answer: null, ...fields,
})
const setRecordings = (recordings: object[], places: object = {}) => {
  backend.queries['recordings:ofExercise'] = {
    clientName: 'Marek', recordings, elsewhere: [], places: { used: 1, limit: 5, isFull: false, canUpgrade: true, ...places },
  }
}
const training = (id: string, name: string, exercises: object[]) =>
  ({ id, name, color: 'a', hasComments: false, decision: null, exercises })
const show = (path = '/clients/u2/plan') => {
  window.history.replaceState(null, '', path)
  return render(<Client id="u2" part="plan" />)
}
const open = async () => {
  show()
  await userEvent.click(button('Trening B'))
  await userEvent.click(button(/^RDL/))
}
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const day = (daysAgo: number) => formatDayOf(Date.now() - daysAgo * DAY, 'pl')
const play = (daysAgo: number) => userEvent.click(button(t('recordings.play', { what: day(daysAgo) })))

beforeEach(() => {
  backend.asked = {}
  backend.queries = {
    'comments:list': [],
    'trainings:ofClient': {
      id: 'u2', name: 'Marek', viewer: 'coach', cycle: { kind: 'simple', repeats: 2 },
      steps: [{ key: '1', finishedOn: null, trainings: 2 }], current: '1', shown: '1', draft: null, next: null, summary: null,
      trainings: [
        training('t1', 'Trening A', [exercise('e1', 'Dipy')]),
        training('t2', 'Trening B', [exercise('e2', 'RDL', { hasNewRecording: true })]),
      ],
      week: { sets: 0, bodyParts: BODY_PARTS.map((part) => ({ part, sets: 0 })) },
    },
  }
  setRecordings([])
  backend.mutate.mockReset().mockResolvedValue(null)
  setVideos()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('a client’s recordings, for their coach', () => {
  it('are marked by the exercise in the plan', async () => {
    show()
    expect(within(button(/^Dipy/)).queryByText(t('recordings.new'))).not.toBeInTheDocument()
    await userEvent.click(button('Trening B'))
    expect(within(button(/^RDL/)).getByText(t('recordings.new'))).toBeInTheDocument()
  })

  it('take no room without any', async () => {
    await open()
    expect(screen.queryByRole('heading', { name: t('recordings.title') })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('recordings.title') })).not.toBeInTheDocument()
  })

  it('open on the newest new one, which is watched once it plays and not before', async () => {
    setRecordings([recording('r3', 1), recording('r2', 2, { isNew: true, question: 'Prosto?' }), recording('r1', 3, { isNew: true })])
    await open()
    expect(screen.getByText('Prosto?')).toBeInTheDocument()
    expect(screen.getByText(t('recordings.deletedOn', { day: day(-28) }))).toBeInTheDocument()
    expect(within(button(new RegExp(`^${day(3)}`))).getByText(t('recordings.new'))).toBeInTheDocument()
    expect(backend.mutate).not.toHaveBeenCalled()
    await play(2)
    act(() => void document.querySelector('video')!.dispatchEvent(new Event('playing')))
    expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('recordings:watch', { id: 'r2' })
  })

  it('stay new when this browser can’t show the picture', async () => {
    setVideos({ width: 0 })
    setRecordings([recording('r2', 2, { isNew: true })])
    await open()
    await play(2)
    expect(screen.getByRole('alert')).toHaveTextContent(t('recordings.cantPlay'))
    expect(backend.mutate).not.toHaveBeenCalled()
  })

  it('go on playing when the live data changes', async () => {
    setRecordings([recording('r2', 2, { isNew: true })])
    const { rerender } = show(recordingsPath('u2', 'e2', null))
    await play(2)
    const video = document.querySelector('video')
    setRecordings([recording('r4', 0, { isNew: true }), recording('r2', 2, { url: 'https://files.test/other' })])
    rerender(<Client id="u2" part="plan" />)
    expect(document.querySelector('video')).toBe(video)
    expect(video).toHaveAttribute('src', 'https://files.test/r2')
  })

  it('get one answer, which the coach can change', async () => {
    setRecordings([recording('r1', 1, { question: 'Prosto?' })])
    const { rerender } = show(recordingsPath('u2', 'e2', null))
    await userEvent.click(button(t('comments.reply')))
    await userEvent.type(screen.getByLabelText(t('comments.yourReply')), 'Tak')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).toHaveBeenLastCalledWith('recordings:answer', { id: 'r1', text: 'Tak' })
    setRecordings([recording('r1', 1, { question: 'Prosto?', answer: { text: 'Tak', authorName: 'Ola', isMine: true, at: Date.now() } })])
    rerender(<Client id="u2" part="plan" />)
    expect(screen.queryByRole('button', { name: t('comments.reply') })).not.toBeInTheDocument()
    await userEvent.click(button(t('comments.change')))
    expect(screen.getByLabelText(t('comments.yourReply'))).toHaveValue('Tak')
  })

  it('leave an earlier coach’s answer as it is', async () => {
    setRecordings([recording('r1', 1, { answer: { text: 'Tak', authorName: 'Jan', isMine: false, at: Date.now() } })])
    await open()
    expect(screen.getByText('Tak')).toBeInTheDocument()
    for (const name of [t('comments.reply'), t('comments.change')]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    }
  })
})

describe('when the client’s places are used up', () => {
  it('says so, with “Upgrade” that only tells it is in development', async () => {
    setRecordings([], { used: 5, isFull: true })
    await open()
    expect(screen.getByText(t('recordings.placesUsed', { used: 5, limit: 5 }))).toBeInTheDocument()
    expect(screen.queryByText(t('recordings.upgradeText'))).not.toBeInTheDocument()
    await userEvent.click(button(t('recordings.upgrade')))
    expect(screen.getByText(t('recordings.upgradeText')).closest('[role=status]')).not.toBeNull()
    expect(backend.mutate).not.toHaveBeenCalled()
  })

  it('has no “Upgrade” when no plan has more', async () => {
    setRecordings([], { used: 50, limit: 50, isFull: true, canUpgrade: false })
    await open()
    expect(screen.getByText(t('recordings.placesUsed', { used: 50, limit: 50 }))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('recordings.upgrade') })).not.toBeInTheDocument()
  })
})

describe('the address from a client’s card', () => {
  it('opens the exercise at its recordings, in its week, and leaves the plan behind it', async () => {
    setRecordings([recording('r1', 1, { isNew: true })])
    show(recordingsPath('u2', 'e2', '1'))
    expect(backend.asked['trainings:ofClient']).toMatchObject({ step: '1' })
    expect(screen.getByRole('dialog', { name: 'RDL' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: t('recordings.title') })).toHaveFocus()
    await userEvent.click(button(t('sheet.close')))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(window.location.pathname).toBe('/clients/u2/plan')
  })

  it('opens on a phone too, and stays on that training', async () => {
    setPhone()
    setRecordings([recording('r1', 1, { isNew: true })])
    show(recordingsPath('u2', 'e2', null))
    expect(screen.getByRole('dialog', { name: 'RDL' })).toBeInTheDocument()
    await userEvent.click(button(t('sheet.close')))
    const training = (name: string) => screen.getByRole('heading', { level: 3, name, hidden: true })
    expect(training('Trening B').closest('[inert]')).toBeNull()
    expect(training('Trening A').closest('[inert]')).not.toBeNull()
  })

  it('shows only the plan when the exercise has left it', () => {
    show(recordingsPath('u2', 'gone', null))
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(button(/^Dipy/)).toBeInTheDocument()
  })
})
