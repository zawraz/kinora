import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../../convex/_generated/dataModel'
import App from '../App'
import { setLanguage } from '../i18n'
import { utcOffset } from '../lib/dates'
import { endNotifications, openFromNotifications } from '../lib/notifications'
import { timerSoundsOn } from '../lib/timerSounds'
import { t } from '../test/t'
import { Comments } from './client/Comments'
import { CoachToast } from './CoachToast'

const backend = vi.hoisted(() => ({ queries: {} as Record<string, unknown>, language: null as string | null, mutate: vi.fn() }))
vi.mock('convex/react', async (original) => ({
  ...(await original<object>()),
  useConvexAuth: () => ({ isLoading: false, isAuthenticated: true }),
  useQuery: (query: FunctionReference<'query'>, args: unknown) => {
    const name = getFunctionName(query)
    return args === 'skip' ? undefined : name in backend.queries ? backend.queries[name] : null
  },
  usePaginatedQuery: () => ({ results: [], status: 'Exhausted', loadMore: vi.fn() }),
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))
vi.mock('@convex-dev/auth/react', () => ({ useAuthActions: () => ({ signOut: vi.fn() }) }))

const DAY = 24 * 60 * 60 * 1000
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/1'
/** The browser: what it allows, what the person answers when it asks, and its address for notifications. */
const browser = { permission: 'default', answer: 'granted', subscription: null as object | null }
const subscribe = vi.fn()
const worker = new EventTarget()

const knows = (language: string | null, hasWritten = false, offset = utcOffset()) => {
  backend.queries['notifications:here'] = { publicKey: 'AQAB', language, utcOffset: language && offset, hasWritten }
}
const newSubscription = () => ({
  endpoint: ENDPOINT,
  toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: 'p', auth: 'a' } }),
  unsubscribe: async () => {
    browser.subscription = null
    return true
  },
})
const setBrowser = () => {
  const registration = { pushManager: { getSubscription: async () => browser.subscription, subscribe } }
  vi.stubGlobal('PushManager', class {})
  vi.stubGlobal('Notification', {
    get permission() {
      return browser.permission
    },
    requestPermission: vi.fn(async () => (browser.permission = browser.answer)),
  })
  Object.assign(worker, { ready: Promise.resolve(registration), getRegistration: async () => registration })
  Object.defineProperty(navigator, 'serviceWorker', { value: worker, configurable: true })
}
/** Safari in a tab of an iPhone, which has none of it. */
const setIPhone = () => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'serviceWorker')
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')
}

const button = (name: string) => screen.getByRole('button', { name })
/** On or off, of the notifications: the sounds of the timers have the same two. */
const choice = (name: string) => within(screen.getByRole('group', { name: t('notifications.title') })).getByRole('button', { name })
const offer = () => screen.queryByRole('region', { name: t('notifications.offer') })
/** Gone from the screen, or on its way out. */
const isOffered = () => !!offer() && !offer()!.closest('[inert]')
const review = (id: string) => ({ id, coachName: 'Ola', at: 1, text: 'Tak dalej', place: null, changes: [] })

beforeEach(() => {
  Object.assign(browser, { permission: 'default', answer: 'granted', subscription: null })
  subscribe.mockReset().mockImplementation(async () => (browser.subscription = newSubscription()))
  backend.queries = { 'users:me': { id: 'u2', role: 'client', name: 'Marek', firstName: 'Marek' }, 'reviews:mine': [], 'accounts:deletedHere': null }
  knows(null)
  backend.mutate.mockReset().mockImplementation(async (name, args) => {
    if (name === 'notifications:turnOn') knows(args.language)
    if (name === 'notifications:turnOff') knows(null)
  })
  setBrowser()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  window.history.replaceState(null, '', '/settings')
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  Reflect.deleteProperty(navigator, 'serviceWorker')
})

describe('a coach', () => {
  const NOTES = { items: [], hasMoreTicked: false, newestTickedAt: null }
  beforeEach(() => {
    backend.queries = { ...backend.queries, 'users:me': { id: 'u1', role: 'coach', name: 'Ola', firstName: 'Ola' }, 'coachings:clients': [], 'notebook:mine': NOTES }
  })

  it('reads in the settings that theirs are about notes', async () => {
    render(<App online />)
    expect(await screen.findByText(t('notifications.whenCoach'), { exact: false })).toBeVisible()
    expect(screen.queryByText(t('notifications.when'), { exact: false })).toBeNull()
  })

  it('turns the sounds of the timers off and on again, on this device', () => {
    const { unmount } = render(<App online />)
    const sounds = (name: string) => within(screen.getByRole('group', { name: t('settings.sounds') })).getByRole('button', { name })
    expect(sounds(t('notifications.on'))).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(sounds(t('notifications.off')))
    expect(timerSoundsOn()).toBe(false)
    unmount()
    render(<App online />)
    expect(sounds(t('notifications.off'))).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(sounds(t('notifications.on')))
    expect(timerSoundsOn()).toBe(true)
  })

  it('is offered them with a note that has a deadline, not with another, and not again soon', async () => {
    window.history.replaceState(null, '', '/notes')
    render(<App online />)
    const field = await screen.findByLabelText(t('notebook.new'))
    await userEvent.type(field, 'A{Enter}')
    expect(isOffered()).toBe(false)
    const withDeadline = async () => {
      await userEvent.type(field, 'B')
      await userEvent.click(button(t('notebook.addDeadline')))
      await userEvent.click(button(t('notebook.add')))
    }
    await withDeadline()
    await waitFor(() => expect(isOffered()).toBe(true))
    await userEvent.click(button(t('notifications.notNow')))
    await waitFor(() => expect(isOffered()).toBe(false))
    await withDeadline()
    expect(isOffered()).toBe(false)
  })
})

describe('in the settings a client', () => {
  const row = async () => within(await screen.findByRole('group', { name: t('notifications.title') }))
  const isOn = async () => (await row()).getByRole('button', { name: t('notifications.on') }).getAttribute('aria-pressed') === 'true'

  it('turns notifications on, which asks for permission only then, and off again', async () => {
    render(<App online />)
    expect(await isOn()).toBe(false)
    expect(Notification.requestPermission).not.toHaveBeenCalled()
    expect(screen.queryByText(t('notifications.onlyHere'), { exact: false })).toBeNull()

    await userEvent.click(choice(t('notifications.on')))
    await waitFor(async () => expect(await isOn()).toBe(true))
    expect(Notification.requestPermission).toHaveBeenCalledOnce()
    expect(subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: new Uint8Array([1, 0, 1]) })
    expect(backend.mutate).toHaveBeenLastCalledWith('notifications:turnOn', { endpoint: ENDPOINT, p256dh: 'p', auth: 'a', language: 'pl', utcOffset: utcOffset() })
    expect(screen.getByText(t('notifications.onlyHere'), { exact: false })).toBeVisible()

    await userEvent.click(choice(t('notifications.off')))
    await waitFor(async () => expect(await isOn()).toBe(false))
    expect(backend.mutate).toHaveBeenLastCalledWith('notifications:turnOff', { endpoint: ENDPOINT })
    expect(browser.subscription).toBeNull()
  })

  it('reads why they can’t be turned on once the browser blocks them', async () => {
    browser.answer = 'denied'
    render(<App online />)
    await row()
    await userEvent.click(choice(t('notifications.on')))
    expect(await screen.findByText(t('notifications.blocked'))).toBeVisible()
    for (const name of [t('notifications.on'), t('notifications.off')]) expect(choice(name)).toBeDisabled()
    expect(backend.mutate).not.toHaveBeenCalled()
  })

  it('reads how to put the app on the home screen of an iPhone', async () => {
    setIPhone()
    render(<App online />)
    expect(await screen.findByText(t('notifications.onHomeScreen'))).toBeVisible()
    expect(choice(t('notifications.on'))).toBeDisabled()
  })

  it('is told when it failed', async () => {
    subscribe.mockRejectedValue(new Error('No'))
    render(<App online />)
    await row()
    await userEvent.click(choice(t('notifications.on')))
    expect(await screen.findByRole('alert')).toHaveTextContent(t('client.failed'))
    expect(await isOn()).toBe(false)
  })

  it('gets them by the clock there, also after it was moved', async () => {
    browser.permission = 'granted'
    browser.subscription = newSubscription()
    knows('pl', false, utcOffset() - 60)
    render(<App online />)
    await waitFor(() => expect(backend.mutate).toHaveBeenLastCalledWith('notifications:turnOn', { endpoint: ENDPOINT, p256dh: 'p', auth: 'a', language: 'pl', utcOffset: utcOffset() }))
    expect(backend.mutate).toHaveBeenCalledOnce()
  })

  it('gets them in the language the app has there', async () => {
    browser.permission = 'granted'
    browser.subscription = newSubscription()
    knows('pl')
    render(<App online />)
    await waitFor(async () => expect(await isOn()).toBe(true))
    expect(backend.mutate).not.toHaveBeenCalled()
    act(() => setLanguage('en'))
    await waitFor(() => expect(backend.mutate).toHaveBeenLastCalledWith('notifications:turnOn', expect.objectContaining({ endpoint: ENDPOINT, language: 'en' })))
  })

  it('has no such line without the keys or in a browser without them, as a coach has none', async () => {
    backend.queries['notifications:here'] = null
    const { unmount } = render(<App online />)
    await act(async () => {})
    expect(screen.queryByText(t('notifications.title'))).toBeNull()
    unmount()
    knows(null)
    vi.unstubAllGlobals()
    render(<App online />)
    await act(async () => {})
    expect(screen.queryByText(t('notifications.title'))).toBeNull()
  })
})

it('a device where someone signs out gets no more', async () => {
  browser.permission = 'granted'
  browser.subscription = newSubscription()
  knows('pl')
  render(<App online />)
  await waitFor(() => expect(choice(t('notifications.on'))).toHaveAttribute('aria-pressed', 'true'))
  endNotifications({ isSigningOut: true })
  await waitFor(() => expect(browser.subscription).toBeNull())
})

describe('the app offers them', () => {
  it('with the first plan, and then 30 days after the last answer', async () => {
    const { rerender, unmount } = render(<CoachToast />)
    await act(async () => {})
    expect(isOffered()).toBe(false)
    rerender(<CoachToast hasPlan />)
    await waitFor(() => expect(isOffered()).toBe(true))
    await userEvent.click(button(t('notifications.notNow')))
    expect(isOffered()).toBe(false)
    expect(Notification.requestPermission).not.toHaveBeenCalled()
    unmount()

    const now = Date.now()
    for (const [days, isDue] of [[29, false], [30, true]] as const) {
      vi.spyOn(Date, 'now').mockReturnValue(now + days * DAY + 1000)
      const { unmount } = render(<CoachToast hasPlan />)
      await act(async () => {})
      expect(isOffered()).toBe(isDue)
      unmount()
    }
  })

  it('and turns them on from there', async () => {
    render(<CoachToast hasPlan />)
    await screen.findByText(t('notifications.offer'))
    await userEvent.click(button(t('notifications.turnOn')))
    await waitFor(() => expect(isOffered()).toBe(false))
    expect(backend.mutate).toHaveBeenLastCalledWith('notifications:turnOn', expect.objectContaining({ endpoint: ENDPOINT }))
  })

  it('still when the permission was only closed, and no longer once it was refused', async () => {
    browser.answer = 'default'
    render(<CoachToast hasPlan />)
    await screen.findByText(t('notifications.offer'))
    await userEvent.click(button(t('notifications.turnOn')))
    expect(isOffered()).toBe(true)
    browser.answer = 'denied'
    await userEvent.click(button(t('notifications.turnOn')))
    await waitFor(() => expect(isOffered()).toBe(false))
  })

  it('on an iPhone by saying how to add the app to the home screen', async () => {
    setIPhone()
    render(<CoachToast hasPlan />)
    await screen.findByText(t('notifications.offer'))
    await userEvent.click(button(t('notifications.turnOn')))
    expect(screen.getByText(t('notifications.onHomeScreen'))).toBeVisible()
    await userEvent.click(button(t('unsaved.lostSeen')))
    expect(isOffered()).toBe(false)
  })

  it('in the first review, once, and in no later one', async () => {
    localStorage.setItem('kinora.notificationOffers', JSON.stringify({ at: Date.now() }))
    backend.queries['reviews:mine'] = [review('r1')]
    const { unmount } = render(<CoachToast hasPlan />)
    await waitFor(() => expect(isOffered()).toBe(true))
    expect(offer()!.closest('[role=status]')).toHaveTextContent('Tak dalej')
    await userEvent.click(button(t('notifications.notNow')))
    expect(isOffered()).toBe(false)
    expect(screen.getByText('Tak dalej')).toBeVisible()
    unmount()
    const second = render(<CoachToast hasPlan />)
    await act(async () => {})
    expect(isOffered()).toBe(false)
    second.unmount()

    localStorage.clear()
    backend.queries['reviews:mine'] = [review('r2'), review('r1')]
    render(<CoachToast />)
    await act(async () => {})
    expect(screen.getByText('Tak dalej')).toBeVisible()
    expect(isOffered()).toBe(false)
  })

  it('not again right after a review that was closed with the offer', async () => {
    backend.queries['reviews:mine'] = [review('r1')]
    render(<CoachToast hasPlan />)
    await waitFor(() => expect(isOffered()).toBe(true))
    await userEvent.click(button(t('sheet.close')))
    expect(isOffered()).toBe(false)
  })

  it('after the first comment only', async () => {
    for (const hasWritten of [false, true]) {
      knows(null, hasWritten)
      backend.queries['comments:list'] = []
      const { unmount } = render(<Comments trainingId={'t1' as Id<'trainings'>} viewer="client" />)
      await act(async () => {})
      expect(isOffered()).toBe(false)
      await userEvent.click(button(t('comments.add')))
      fireEvent.change(screen.getByLabelText(t('comments.yours')), { target: { value: 'Boli' } })
      await userEvent.click(button(t('client.save')))
      await waitFor(() => expect(button(t('comments.add'))).toBeVisible())
      expect(isOffered()).toBe(!hasWritten)
      unmount()
    }
  })

  it('in one place at a time: the one after a comment takes the place of the one on the home screen', async () => {
    backend.queries['comments:list'] = []
    const { container } = render(<><CoachToast hasPlan /><div data-testid="sheet"><Comments trainingId={'t1' as Id<'trainings'>} viewer="client" /></div></>)
    await waitFor(() => expect(isOffered()).toBe(true))
    await userEvent.click(button(t('comments.add')))
    fireEvent.change(screen.getByLabelText(t('comments.yours')), { target: { value: 'Boli' } })
    await userEvent.click(button(t('client.save')))
    await waitFor(() => expect(within(screen.getByTestId('sheet')).getByRole('region', { name: t('notifications.offer') })).toBeVisible())
    const open = [...container.querySelectorAll('section h2')].filter((heading) => heading.textContent === t('notifications.offer') && !heading.closest('[inert]'))
    expect(open).toHaveLength(1)
  })

  it('nowhere while they are on or blocked', async () => {
    browser.permission = 'denied'
    const { unmount } = render(<CoachToast hasPlan />)
    await act(async () => {})
    expect(isOffered()).toBe(false)
    unmount()
    Object.assign(browser, { permission: 'granted', subscription: newSubscription() })
    knows('pl')
    render(<CoachToast hasPlan />)
    await act(async () => {})
    expect(isOffered()).toBe(false)
  })
})

describe('a tapped notification', () => {
  const EXERCISE = { id: 'e1', name: 'Dipy', sets: 3, measure: 'reps', target: '6–8', note: '', bodyParts: [], hasComments: true, results: [], done: null }
  const page = {
    id: 'u2', name: 'Marek', viewer: 'client', cycle: { kind: 'simple', repeats: 2 }, current: '1', shown: '1', unsaved: null, summary: null,
    steps: [{ key: '1', finishedOn: null, trainings: 1 }], week: { sets: 0, bodyParts: [] }, paces: {},
    trainings: [{ id: 't1', name: 'Góra', color: 'a', hasComments: true, decision: null, exercises: [EXERCISE] }],
  }
  const openAt = (path: string, place: object | null) => {
    Object.assign(backend.queries, { 'trainings:ofClient': page, 'comments:placeOf': place, 'comments:list': undefined, 'coachings:coach': { name: 'Ola' } })
    knows('pl')
    window.history.replaceState(null, '', path)
    return render(<App online />)
  }
  const sheet = () => screen.queryByRole('dialog')

  it('opens the exercise with the answered comment, and home once that is closed', async () => {
    const { rerender } = openAt('/comments/c1', { trainingId: 't1', exerciseId: 'e1', step: null })
    expect(within(sheet()!).getByRole('heading', { name: 'Dipy' })).toBeVisible()
    backend.queries['comments:list'] = []
    rerender(<App online />)
    expect(within(sheet()!).getByRole('heading', { name: t('comments.title') })).toHaveFocus()
    await userEvent.click(within(sheet()!).getByRole('button', { name: t('sheet.close') }))
    await waitFor(() => expect(window.location.pathname).toBe('/'))
    expect(sheet()).toBeNull()
  })

  it('opens the comments on the training when it was about that', () => {
    openAt('/comments/c1', { trainingId: 't1', exerciseId: null, step: null })
    expect(within(sheet()!).getByRole('heading', { name: 'Góra' })).toBeVisible()
  })

  it('opens all remarks when it was about neither', async () => {
    openAt('/comments/c1', null)
    await waitFor(() => expect(window.location.pathname).toBe('/remarks'))
  })

  it('opens it in the app that is open already, twice too, but not over something half written', async () => {
    openFromNotifications()
    openAt('/', { trainingId: 't1', exerciseId: null, step: null })
    expect(sheet()).toBeNull()
    const tap = () => act(async () => void worker.dispatchEvent(new MessageEvent('message', { data: { kind: 'open', path: '/comments/c1' } })))
    backend.queries['comments:list'] = []
    for (let i = 0; i < 2; i++) {
      await tap()
      expect(sheet()).toBeVisible()
      await userEvent.click(within(sheet()!).getByRole('button', { name: t('sheet.close') }))
      await waitFor(() => expect(sheet()).toBeNull())
    }
    await userEvent.click(screen.getByRole('button', { name: /^Dipy/ }))
    await userEvent.click(within(sheet()!).getByRole('button', { name: t('comments.add') }))
    fireEvent.change(screen.getByLabelText(t('comments.yours')), { target: { value: 'Bo' } })
    await tap()
    expect(window.location.pathname).toBe('/')
    expect(screen.getByLabelText(t('comments.yours'))).toHaveValue('Bo')
  })
})
