import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ConvexError } from 'convex/values'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../../../convex/_generated/dataModel'
import { UploadStatus } from '../../components/UploadStatus'
import i18n from '../../i18n'
import { goTo } from '../../lib/path'
import { formatDayOf } from '../../lib/recordings'
import { whenQuiet } from '../../lib/reload'
import { discardUpload } from '../../lib/uploads'
import { setPhone } from '../../test/phone'
import { t } from '../../test/t'
import { FakeRequest, fileOf, setVideos } from '../../test/video'
import { RecordingsSheet } from './RecordingsSheet'

const backend = vi.hoisted(() => ({ queries: {} as Record<string, unknown>, mutate: vi.fn() }))
vi.mock('convex/react', () => ({
  useQuery: (query: FunctionReference<'query'>) => backend.queries[getFunctionName(query)],
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))

const DAY = 24 * 60 * 60 * 1000
const MB = 1024 * 1024
const ID = 'e1' as Id<'exercises'>
const recording = (id: string, daysAgo: number, fields: object = {}) => ({
  id, at: Date.now() - daysAgo * DAY, until: Date.now() + (30 - daysAgo) * DAY,
  seconds: 24, url: `https://files.test/${id}`, isNew: false, question: null, answer: null, ...fields,
})
const setPage = (recordings: object[], places: object | null = {}, elsewhere: object[] = [], isGone = false, isInPlan = !isGone) => {
  const used = recordings.length + elsewhere.length
  backend.queries['recordings:ofExercise'] = {
    clientName: 'Marek', recordings, elsewhere, isGone, isInPlan,
    places: places && { used, limit: 5, isFull: used >= 5, canUpgrade: false, isStorageFull: false, ...places },
  }
}
const sheet = () => <RecordingsSheet exerciseId={ID} name="Przysiad" onClose={onClose} />
const onClose = vi.fn()
const button = (name: string | RegExp) => screen.getByRole('button', { name })
const maybe = (name: string) => screen.queryByRole('button', { name })
/** Past `accept`, which only suggests. */
const choose = (file: File, label = t('recordings.choose')) =>
  fireEvent.change(screen.getByLabelText(label, { selector: 'input' }), { target: { files: [file] } })
const day = (time: number) => formatDayOf(time, 'pl')
/** Everything the server is asked, but for the name of what it answers. */
const calls = (name: string) => backend.mutate.mock.calls.filter(([each]) => each === name).map(([, args]) => args as unknown)

beforeEach(() => {
  setPage([])
  backend.queries['users:me'] = { id: 'u1', role: 'client' }
  backend.mutate.mockReset().mockImplementation(async (name: string) =>
    name === 'recordings:start' ? 'https://up.test' : name === 'recordings:attach' ? { id: 'n1' } : null,
  )
  onClose.mockReset()
  FakeRequest.all = []
  vi.stubGlobal('XMLHttpRequest', FakeRequest)
  setVideos()
  vi.spyOn(console, 'error').mockImplementation(() => {})
})
afterEach(() => {
  act(() => discardUpload(ID))
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('choosing a video', () => {
  it('films only where there is a touch screen', () => {
    const { unmount } = render(sheet())
    expect(maybe(t('recordings.film'))).not.toBeInTheDocument()
    expect(button(t('recordings.choose'))).toBeInTheDocument()
    unmount()
    setPhone()
    render(sheet())
    expect(button(t('recordings.film'))).toBeInTheDocument()
    expect(screen.getByLabelText(t('recordings.film'), { selector: 'input' })).toHaveAttribute('capture')
    expect(screen.getByLabelText(t('recordings.choose'), { selector: 'input' })).not.toHaveAttribute('capture')
  })

  it('refuses one that is too large, saying its size, and anything but a video', () => {
    render(sheet())
    choose(fileOf(50.1))
    expect(screen.getByRole('alert')).toHaveTextContent(t('recordings.problems.TOO_LARGE', { size: 51, max: 50 }))
    choose(fileOf(1, 'plan.pdf', 'application/pdf'))
    expect(screen.getByRole('alert')).toHaveTextContent(t('recordings.problems.NOT_A_VIDEO'))
    choose(fileOf(50))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('dialog', { name: t('recordings.yours') })).toBeInTheDocument()
    expect(backend.mutate).not.toHaveBeenCalled()
  })

  it('takes one of any length, also when it can’t be read', async () => {
    render(sheet())
    choose(fileOf(17, 'IMG_1.MOV', ''))
    const video = document.querySelector('video')!
    Object.defineProperty(video, 'duration', { value: Infinity, configurable: true })
    fireEvent.loadedMetadata(video)
    fireEvent.error(video)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    await userEvent.click(button(t('client.save')))
    await FakeRequest.last().answer('s1')
    expect(FakeRequest.last().headers).toEqual({ 'Content-Type': 'video/quicktime' })
    expect(calls('recordings:attach')).toEqual([{ exerciseId: ID, storageId: 's1', question: '' }])
  })
})

describe('sending', () => {
  const save = async () => {
    choose(fileOf(17))
    await userEvent.type(screen.getByLabelText(t('recordings.question')), 'Prosto?')
    await userEvent.click(button(t('client.save')))
  }

  it('says until when it is kept, shows the progress and ends at the list', async () => {
    const { rerender } = render(sheet())
    choose(fileOf(17))
    const video = document.querySelector('video')!
    Object.defineProperty(video, 'duration', { value: 90.4, configurable: true })
    fireEvent.loadedMetadata(video)
    expect(screen.getByText('1:30')).toBeInTheDocument()
    expect(screen.getByText(t('recordings.private', { day: day(Date.now() + 30 * DAY) }))).toBeInTheDocument()
    await userEvent.click(button(t('client.save')))
    expect(calls('recordings:start')).toEqual([{ exerciseId: ID }])
    FakeRequest.last().progress(12.7 * MB)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuetext', '12 z 17 MB')
    await FakeRequest.last().answer('s1')
    expect(calls('recordings:attach')).toEqual([{ exerciseId: ID, storageId: 's1', question: '', seconds: 90.4 }])
    setPage([recording('n1', 0)])
    rerender(sheet())
    expect(screen.getByRole('status')).toHaveTextContent(t('recordings.isSent'))
    expect(screen.getByRole('group', { name: t('recordings.title') })).toHaveFocus()
    expect(button(t('recordings.remove'))).toBeInTheDocument()
  })

  it('after a broken connection tries again with the same video and question', async () => {
    render(sheet())
    await save()
    await FakeRequest.last().fail()
    expect(screen.getByRole('alert')).toHaveTextContent(t('recordings.failed'))
    await userEvent.click(button(t('recordings.retry')))
    expect(FakeRequest.all).toHaveLength(2)
    await FakeRequest.last().answer('s1')
    expect(calls('recordings:attach')).toEqual([{ exerciseId: ID, storageId: 's1', question: 'Prosto?' }])
  })

  it('doesn’t send the file again when only the last step failed', async () => {
    render(sheet())
    await save()
    const mutate = backend.mutate.getMockImplementation()!
    backend.mutate.mockImplementation(async (name: string, args: unknown) => {
      if (name === 'recordings:attach' && calls(name).length === 1) throw new Error('offline')
      return (await mutate(name, args)) as unknown
    })
    await FakeRequest.last().answer('s1')
    await userEvent.click(button(t('recordings.retry')))
    expect(FakeRequest.all).toHaveLength(1)
    expect(calls('recordings:attach')).toHaveLength(2)
    expect(screen.getByRole('status')).toHaveTextContent(t('recordings.isSent'))
  })

  it('sends the file again when the server no longer has it', async () => {
    render(sheet())
    await save()
    backend.mutate.mockImplementation(async (name: string) => (name === 'recordings:start' ? 'u' : { problem: 'FILE_GONE' }))
    await FakeRequest.last().answer('s1')
    await userEvent.click(button(t('recordings.retry')))
    expect(FakeRequest.all).toHaveLength(2)
  })

  it('goes back to the video with what the server says is wrong', async () => {
    render(sheet())
    await save()
    backend.mutate.mockResolvedValue({ problem: 'EXERCISE_GONE' })
    await FakeRequest.last().answer('s1')
    expect(screen.getByRole('alert')).toHaveTextContent(t('recordings.problems.EXERCISE_GONE'))
    expect(screen.getByLabelText(t('recordings.question'))).toHaveValue('Prosto?')
    backend.mutate.mockRejectedValue(new ConvexError({ code: 'NO_COACH' }))
    await userEvent.click(button(t('client.save')))
    expect(screen.getByRole('alert')).toHaveTextContent(t('recordings.problems.NO_COACH'))
  })

  it('really stops when cancelled, and keeps the video', async () => {
    render(sheet())
    await save()
    await userEvent.click(button(t('client.cancel')))
    expect(FakeRequest.last().isAborted).toBe(true)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByLabelText(t('recordings.question'))).toHaveValue('Prosto?')
    await userEvent.click(button(t('client.cancel')))
    expect(button(t('recordings.choose'))).toBeInTheDocument()
    expect(calls('recordings:attach')).toEqual([])
  })

  it('deletes the recording when cancelled just as it was made', async () => {
    render(sheet())
    await save()
    let answer = (_: unknown) => {}
    backend.mutate.mockImplementation((name: string) =>
      name === 'recordings:attach' ? new Promise((resolve) => (answer = resolve)) : Promise.resolve(null),
    )
    await FakeRequest.last().answer('s1')
    await userEvent.click(button(t('client.cancel')))
    await act(async () => answer({ id: 'n9' }))
    expect(calls('recordings:remove')).toEqual([{ id: 'n9' }])
    expect(screen.getByLabelText(t('recordings.question'))).toBeInTheDocument()
  })

  it('has it in the list, and no video to send again, when cancelled too late and deleting it fails', async () => {
    const { rerender } = render(sheet())
    await save()
    let answer = (_: unknown) => {}
    backend.mutate.mockImplementation((name: string) =>
      name === 'recordings:attach' ? new Promise((resolve) => (answer = resolve)) : Promise.reject(new Error('Down')),
    )
    await FakeRequest.last().answer('s1')
    await userEvent.click(button(t('client.cancel')))
    setPage([recording('n9', 0)])
    await act(async () => answer({ id: 'n9' }))
    rerender(sheet())
    expect(console.error).toHaveBeenCalled()
    expect(screen.queryByLabelText(t('recordings.question'))).not.toBeInTheDocument()
    expect(button(t('recordings.remove'))).toBeInTheDocument()
  })

  it.each([
    ['PLACES_USED', () => setPage([1, 2, 3, 4, 5].map((ago) => recording(`r${ago}`, ago)))],
    ['STORAGE_FULL', () => setPage([], { isStorageFull: true })],
    ['EXERCISE_GONE', () => setPage([], {}, [], true)],
  ] as const)('refused after the sheet is closed (%s), can be opened to see why and to give the video up', async (problem, meanwhile) => {
    const { unmount } = render(sheet())
    await save()
    unmount()
    render(<UploadStatus />)
    backend.mutate.mockResolvedValue({ problem })
    meanwhile()
    await FakeRequest.last().answer('s1')
    const label = t('recordings.failedOf', { name: 'Przysiad' })
    expect(screen.getByRole('status')).toHaveTextContent(label)
    expect(button(label)).toHaveClass('bg-signal')
    await userEvent.click(button(label))
    const why = {
      PLACES_USED: t('recordings.full', { used: 5, limit: 5 }),
      STORAGE_FULL: t('recordings.storageFull'),
      EXERCISE_GONE: t('recordings.problems.EXERCISE_GONE'),
    }
    expect(screen.getByText(why[problem])).toBeInTheDocument()
    expect(button(t('client.save'))).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(button(t('client.cancel')))
    expect(maybe(t('recordings.choose'))).not.toBeInTheDocument()
    await userEvent.click(button(t('sheet.close')))
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('waits with the video and the question until there is room for everyone’s recordings again', async () => {
    const { rerender } = render(sheet())
    choose(fileOf(17))
    await userEvent.type(screen.getByLabelText(t('recordings.question')), 'Prosto?')
    // It ran out just now, so only the server knows.
    backend.mutate.mockRejectedValue(new ConvexError({ code: 'STORAGE_FULL' }))
    await userEvent.click(button(t('client.save')))
    setPage([recording('r1', 1)], { isStorageFull: true })
    rerender(sheet())
    expect(screen.getByText(t('recordings.storageFull'))).toBeInTheDocument()
    expect(screen.queryByText(t('recordings.failed'))).not.toBeInTheDocument()
    expect(button(t('client.save'))).toHaveAttribute('aria-disabled', 'true')
    backend.mutate.mockClear()
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).not.toHaveBeenCalled()
    setPage([recording('r1', 1)])
    rerender(sheet())
    expect(screen.queryByText(t('recordings.storageFull'))).not.toBeInTheDocument()
    expect(screen.getByLabelText(t('recordings.question'))).toHaveValue('Prosto?')
    expect(button(t('client.save'))).toHaveAttribute('aria-disabled', 'false')
  })

  it('has no way to start one without room for everyone’s, and says the client’s own places first', () => {
    setPage([recording('r1', 1)], { isStorageFull: true })
    const { rerender } = render(sheet())
    expect(screen.getByText(t('recordings.storageFull'))).toBeInTheDocument()
    expect(maybe(t('recordings.choose'))).not.toBeInTheDocument()
    expect(button(t('recordings.remove'))).toBeInTheDocument()
    setPage([1, 2, 3, 4, 5].map((ago) => recording(`r${ago}`, ago)), { isStorageFull: true })
    rerender(sheet())
    expect(screen.queryByText(t('recordings.storageFull'))).not.toBeInTheDocument()
    expect(screen.getByText(t('recordings.full', { used: 5, limit: 5 }))).toBeInTheDocument()
  })

  it('says so when the exercise leaves the plan before the video is sent, also with the sheet closed', () => {
    const { unmount } = render(sheet())
    choose(fileOf(17))
    unmount()
    const { rerender } = render(<UploadStatus />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
    setPage([], {}, [], true)
    rerender(<UploadStatus />)
    expect(button(t('recordings.failedOf', { name: 'Przysiad' }))).toBeInTheDocument()
  })

  describe('of an exercise that has left the plan, while it can still be sent', () => {
    const label = () => t('recordings.failedOf', { name: 'Przysiad' })
    const leave = () => setPage([], {}, [], false, false)

    it('is reached from the header when it was only chosen, and sent', async () => {
      const { unmount } = render(sheet())
      choose(fileOf(17))
      unmount()
      const { rerender } = render(<UploadStatus />)
      expect(screen.queryByRole('button')).not.toBeInTheDocument()
      leave()
      rerender(<UploadStatus />)
      expect(screen.getByRole('status')).toHaveTextContent(label())
      await userEvent.click(button(label()))
      // Another one instead stays in reach too.
      choose(fileOf(18), t('recordings.chooseAnother'))
      await userEvent.click(button(t('sheet.close')))
      await userEvent.click(button(label()))
      await userEvent.click(button(t('client.save')))
      await FakeRequest.last().answer('s1')
      expect(calls('recordings:attach')).toEqual([{ exerciseId: ID, storageId: 's1', question: '' }])
      await userEvent.click(button(t('sheet.close')))
      expect(screen.queryByRole('button')).not.toBeInTheDocument()
    })

    it('stays in reach after its upload is cancelled', async () => {
      const { unmount } = render(sheet())
      await save()
      unmount()
      leave()
      render(<UploadStatus />)
      await userEvent.click(button(t('recordings.sendingOf', { name: 'Przysiad' })))
      await userEvent.click(button(t('client.cancel')))
      await userEvent.click(button(t('sheet.close')))
      expect(button(label())).toBeInTheDocument()
    })

    it('says why and can be given up when it is too late by then', async () => {
      const { unmount } = render(sheet())
      choose(fileOf(17))
      unmount()
      leave()
      render(<UploadStatus />)
      await userEvent.click(button(label()))
      backend.mutate.mockRejectedValue(new ConvexError({ code: 'EXERCISE_NOT_FOUND' }))
      await userEvent.click(button(t('client.save')))
      expect(screen.getByRole('alert')).toHaveTextContent(t('recordings.problems.EXERCISE_GONE'))
      await userEvent.click(button(t('client.cancel')))
      await userEvent.click(button(t('sheet.close')))
      expect(screen.queryByRole('button')).not.toBeInTheDocument()
    })
  })

  it('goes on after the sheet is closed, and then says when it fails', async () => {
    const { unmount } = render(sheet())
    await save()
    await userEvent.click(button(t('sheet.close')))
    expect(onClose).toHaveBeenCalled()
    unmount()
    render(<UploadStatus />)
    expect(button(t('recordings.sendingOf', { name: 'Przysiad' }))).toBeInTheDocument()
    await FakeRequest.last().fail()
    expect(screen.getByRole('status')).toHaveTextContent(t('recordings.failedOf', { name: 'Przysiad' }))
    await userEvent.click(button(t('recordings.failedOf', { name: 'Przysiad' })))
    await userEvent.click(button(t('recordings.retry')))
    await FakeRequest.last().answer('s1')
    await userEvent.click(button(t('sheet.close')))
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('isn’t shown to someone else who signs in meanwhile', async () => {
    const { unmount } = render(sheet())
    await save()
    unmount()
    backend.queries['users:me'] = { id: 'u2', role: 'client' }
    render(<UploadStatus />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('keeps the page from being left or reloaded without asking', async () => {
    const leave = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    const reload = vi.fn()
    render(sheet())
    expect(leave()).toBe(false)
    await save()
    expect(leave()).toBe(true)
    whenQuiet(reload)
    expect(reload).not.toHaveBeenCalled()
    await FakeRequest.last().answer('s1')
    expect(leave()).toBe(false)
    expect(reload).not.toHaveBeenCalled()
  })

  describe('with a new version of the app waiting', () => {
    const reload = vi.fn()
    const see = (state: 'visible' | 'hidden') => vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
    const show = (state: 'visible' | 'hidden') => {
      see(state)
      document.dispatchEvent(new Event('visibilitychange'))
    }
    const goToAnother = async (path: string) => {
      act(() => goTo(path))
      await act(() => new Promise((resolve) => setTimeout(resolve, 1)))
    }
    /** Sends a video while the new version comes. */
    const sendAll = async () => {
      reload.mockReset()
      see('visible')
      window.history.replaceState(null, '', '/trainings/t1')
      const { unmount } = render(sheet())
      await save()
      whenQuiet(reload)
      await goToAnother('/')
      show('hidden')
      show('visible')
      expect(reload).not.toHaveBeenCalled()
      await FakeRequest.last().answer('s1')
      expect(screen.getByRole('status')).toHaveTextContent(t('recordings.isSent'))
      expect(reload).not.toHaveBeenCalled()
      return unmount
    }

    it('stays while the sheet is open, also when the camera hides the page, and goes with the next screen', async () => {
      const close = await sendAll()
      await goToAnother('/goals')
      show('hidden')
      show('visible')
      expect(reload).not.toHaveBeenCalled()
      close()
      expect(reload).not.toHaveBeenCalled()
      await goToAnother('/')
      expect(reload).toHaveBeenCalledOnce()
      await goToAnother('/goals')
      expect(reload).toHaveBeenCalledOnce()
    })

    it('stays on a training when the page is hidden, where a set may be half entered', async () => {
      const close = await sendAll()
      window.history.replaceState(null, '', '/trainings/t1')
      close()
      show('hidden')
      expect(reload).not.toHaveBeenCalled()
      show('visible')
      await goToAnother('/')
      expect(reload).toHaveBeenCalledOnce()
    })

    it('goes when the page is hidden, unless another video is chosen by then', async () => {
      const close = await sendAll()
      choose(fileOf(17))
      close()
      show('hidden')
      expect(reload).not.toHaveBeenCalled()
      act(() => discardUpload(ID))
      // Still hidden, and nothing is left to lose.
      await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce())
    })
  })
})

describe('the recordings sent', () => {
  const answer = { text: 'Tak', authorName: 'Ola', isMine: false, at: Date.now() }

  it('has the newest open with the answer, and opens another instead', async () => {
    setPage([recording('r1', 1, { question: 'Prosto?', answer }), recording('r2', 9, { question: 'Nisko?', seconds: null })])
    render(sheet())
    expect(screen.getByText('Prosto?')).toBeInTheDocument()
    expect(screen.getByText('Tak')).toBeInTheDocument()
    expect(screen.getByText(t('recordings.deletedOn', { day: day(Date.now() + 29 * DAY) }))).toBeInTheDocument()
    expect(document.querySelector('video')).toHaveAttribute('preload', 'none')
    await userEvent.click(button(new RegExp(t('recordings.until', { day: day(Date.now() + 21 * DAY) }))))
    expect(screen.getByText('Nisko?')).toBeInTheDocument()
    expect(screen.queryByText('Prosto?')).not.toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: day(Date.now() - 9 * DAY) })).toHaveFocus()
  })

  it('deletes one only after asking', async () => {
    setPage([recording('r1', 1)])
    render(sheet())
    await userEvent.click(button(t('recordings.remove')))
    expect(screen.getByRole('alert')).toHaveTextContent(t('recordings.removeWarning'))
    expect(backend.mutate).not.toHaveBeenCalled()
    await userEvent.click(button(t('recordings.remove')))
    expect(calls('recordings:remove')).toEqual([{ id: 'r1' }])
  })

  it('plays one, and says so when this browser can’t', async () => {
    setPage([recording('r1', 1)])
    const { unmount } = render(sheet())
    const play = () => button(t('recordings.play', { what: day(Date.now() - DAY) }))
    await userEvent.click(play())
    expect(document.querySelector('video')).toHaveAttribute('controls')
    expect(document.querySelector('video')).toHaveFocus()
    unmount()
    // Only the sound.
    setVideos({ width: 0 })
    render(sheet())
    await userEvent.click(play())
    expect(screen.getByRole('alert')).toHaveTextContent(t('recordings.cantPlay'))
    expect(screen.getByText(day(Date.now() - DAY))).toBeInTheDocument()
    expect(button(t('recordings.playAgain'))).toBeInTheDocument()
  })
})

describe('without a place for a new one', () => {
  it('says so before a video is chosen, with when there will be one, and lets any be deleted', async () => {
    setPage([recording('r1', 1), recording('r2', 2)], {}, [
      recording('r3', 3, { exercise: { name: 'Dipy' } }),
      recording('r4', 4, { exercise: { name: '', missing: 'deleted' } }),
      recording('r5', 25, { exercise: { name: 'RDL' } }),
    ])
    render(sheet())
    expect(screen.getByText(t('recordings.full', { used: 5, limit: 5 }))).toBeInTheDocument()
    expect(screen.getByText(new RegExp(t('recordings.fullUntil', { day: day(Date.now() + 5 * DAY) })))).toBeInTheDocument()
    expect(maybe(t('recordings.choose'))).not.toBeInTheDocument()
    expect(screen.queryByText(/Pro\b|abonament/)).not.toBeInTheDocument()
    const others = within(screen.getByRole('heading', { name: t('recordings.elsewhere') }).closest('section')!)
    expect(others.getByText(/^Ćwiczenie usunięte, /)).toBeInTheDocument()
    await userEvent.click(others.getByRole('button', { name: t('recordings.remove') }))
    await userEvent.click(others.getByRole('button', { name: t('recordings.remove') }))
    expect(calls('recordings:remove')).toEqual([{ id: 'r3' }])
  })

  it('after a larger plan ends, counts from when fewer than the limit are left', () => {
    setPage([1, 2, 3, 4, 5, 6, 7].map((ago) => recording(`r${ago}`, ago)))
    render(sheet())
    expect(screen.getByText(t('recordings.full', { used: 7, limit: 5 }))).toBeInTheDocument()
    expect(screen.getByText(new RegExp(t('recordings.overUntil', { day: day(Date.now() + 25 * DAY) })))).toBeInTheDocument()
  })

  it('keeps a video already chosen, to send once there is room', async () => {
    const { rerender } = render(sheet())
    choose(fileOf(17))
    setPage([1, 2, 3, 4, 5].map((ago) => recording(`r${ago}`, ago)))
    rerender(sheet())
    expect(button(t('client.save'))).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(button(t('client.save')))
    expect(backend.mutate).not.toHaveBeenCalled()
    expect(button(t('recordings.remove'))).toBeInTheDocument()
    setPage([])
    rerender(sheet())
    await userEvent.click(button(t('client.save')))
    expect(calls('recordings:start')).toHaveLength(1)
  })

  it('has those of exercises that left the plan, also with free places or without a coach', () => {
    const others = [recording('r3', 3, { exercise: { name: 'Dipy' } })]
    setPage([], {}, others)
    const { rerender } = render(sheet())
    expect(button(t('recordings.choose'))).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: t('recordings.elsewhere') })).toBeInTheDocument()
    expect(button(t('recordings.remove'))).toBeInTheDocument()
    setPage([], null, others)
    rerender(sheet())
    expect(screen.getByText(t('recordings.noCoach'))).toBeInTheDocument()
    expect(button(t('recordings.remove'))).toBeInTheDocument()
  })

  it('without a coach shows those sent, and no way to send another', () => {
    setPage([recording('r1', 1)], null)
    render(sheet())
    expect(screen.getByText(t('recordings.noCoach'))).toBeInTheDocument()
    expect(maybe(t('recordings.choose'))).not.toBeInTheDocument()
    expect(button(t('recordings.remove'))).toBeInTheDocument()
  })
})

it('is all there in English', async () => {
  await i18n.changeLanguage('en')
  setPage([1, 2, 3, 4, 5].map((ago) => recording(`r${ago}`, ago)))
  render(sheet())
  expect(screen.getByText('No room left: 5 of 5.')).toBeInTheDocument()
})
