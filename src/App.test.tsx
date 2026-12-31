import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Id } from '../convex/_generated/dataModel'
import App from './App'
import { loadLanguage, setLanguage } from './i18n'
import { ARMED_AFTER } from './lib/armed'
import { hasUnsaved } from './lib/unsaved'
import { chooseVideo, discardUploads, sendUpload } from './lib/uploads'
import { t } from './test/t'
import { fileOf } from './test/video'

// The backend as the screens see it: each test sets what it answers.
const backend = vi.hoisted(() => ({
  auth: { isLoading: false, isAuthenticated: false },
  queries: {} as Record<string, unknown>,
  asked: {} as Record<string, unknown>,
  chooseRole: vi.fn(),
  mutate: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  flowError: null as { error: string } | null,
}))
vi.mock('convex/react', () => ({
  useConvexAuth: () => backend.auth,
  useQuery: (query: FunctionReference<'query'>, args: unknown) => {
    const name = getFunctionName(query)
    backend.asked[name] = args
    return backend.queries[name]
  },
  usePaginatedQuery: () => ({ results: [], status: 'Exhausted', loadMore: () => {} }),
  useMutation: (mutation: FunctionReference<'mutation'>) => {
    const name = getFunctionName(mutation)
    return name === 'users:chooseRole' ? backend.chooseRole : (args: unknown) => backend.mutate(name, args)
  },
}))
vi.mock('@convex-dev/auth/react', () => ({ useAuthActions: () => ({ signOut: backend.signOut }) }))
vi.mock('@convex-dev/auth/methods/google/react', () => ({
  useSignInWithGoogle: () => ({ signIn: backend.signIn }),
  useOauth: () => ({ flowError: backend.flowError }),
}))

const signedInAs = (role: 'coach' | 'client' | null, isAdmin = false) => {
  backend.auth = { isLoading: false, isAuthenticated: true }
  backend.queries = {
    'users:me': { id: 'u1', name: 'Ola Nowak', firstName: 'Ola', picture: null, role, isAdmin },
    'billing:current': role && { id: 'free' },
    'coachings:clients': [],
    'coachings:board': [],
    'notebook:mine': role === 'coach' ? { items: [], hasMoreTicked: false, newestTickedAt: null } : null,
    'coachings:coach': null,
    'invitations:mine': 'abc123',
    'trainings:ofClient': { id: 'u1', name: 'Ola', viewer: 'client', cycle: { kind: 'simple', repeats: 1 }, steps: [], trainings: [], week: { sets: 0, bodyParts: [] } },
  }
}

/** The page without the header, which has the same "Back" for phones: styles, which these tests don't have, hide one of them. */
const inPage = () => within(screen.getByRole('main'))
const header = () => within(screen.getAllByRole('banner')[0])

/** A client on the coach's home screen. */
const card = (id: string, name: string | null, fields: object = {}) => ({
  id,
  name,
  hasPlan: true,
  step: 1,
  steps: 4,
  isStepEmpty: false,
  isPeriodized: false,
  mesocycle: null,
  completed: 0,
  skipped: 0,
  all: 8,
  toReview: 0,
  remarks: { new: 0, current: 0, newest: null },
  recordings: { new: 0, newest: null },
  ...fields,
})

const menuButton = () => screen.getByRole('button', { name: new RegExp(`^${t('userMenu.label')}`) })
const openMenu = () => userEvent.click(menuButton())

beforeEach(() => {
  backend.auth = { isLoading: false, isAuthenticated: false }
  backend.queries = {}
  backend.flowError = null
  backend.chooseRole.mockReset().mockResolvedValue(null)
  backend.mutate.mockReset().mockResolvedValue(null)
  backend.signIn.mockReset().mockResolvedValue({ status: 'redirect' })
  backend.signOut.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  window.history.replaceState(null, '', '/')
})

it('says when no backend is configured', () => {
  render(<App online={false} />)
  expect(screen.getByRole('status')).toHaveTextContent(t('backend.missing'))
})

it('waits for the session before showing a screen', () => {
  backend.auth = { isLoading: true, isAuthenticated: false }
  render(<App online />)
  expect(screen.getByRole('status')).toHaveTextContent(t('backend.connecting'))
})

it('offers Google to someone signed out, in the chosen language', async () => {
  setLanguage('en')
  render(<App online />)
  await userEvent.click(screen.getByRole('button', { name: 'Continue with Google' }))
  expect(backend.signIn).toHaveBeenCalledOnce()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('explains a sign-in that could not start', async () => {
  backend.signIn.mockResolvedValue({ status: 'error', userError: { error: 'OTHER_ERROR', cause: 'x' } })
  render(<App online />)
  await userEvent.click(screen.getByRole('button', { name: t('signIn.google') }))
  expect(await screen.findByRole('alert')).toHaveTextContent(t('signIn.errors.failed'))
})

it('explains a sign-in cancelled at Google', () => {
  backend.flowError = { error: 'ACCESS_DENIED' }
  render(<App online />)
  expect(screen.getByRole('alert')).toHaveTextContent(t('signIn.errors.cancelled'))
})

it('asks a new user for their role and saves it', async () => {
  signedInAs(null)
  render(<App online />)
  await userEvent.click(screen.getByRole('button', { name: new RegExp(t('chooseRole.coach.title')) }))
  expect(backend.chooseRole).toHaveBeenCalledWith({ role: 'coach' })
})

it('lets them try again when saving the role fails', async () => {
  signedInAs(null)
  backend.chooseRole.mockRejectedValue(new Error('offline'))
  render(<App online />)
  const client = screen.getByRole('button', { name: new RegExp(t('chooseRole.client.title')) })
  await userEvent.click(client)
  expect(await screen.findByRole('alert')).toHaveTextContent(t('chooseRole.failed'))
  expect(client).toBeEnabled()
})

it.each(['coach', 'client'] as const)('greets a %s, shows their plan and signs them out from the menu', async (role) => {
  signedInAs(role)
  render(<App online />)
  if (role === 'client') expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Cześć, Ola!')
  else expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('home.clients'))
  expect(screen.getByText(t(role === 'coach' ? 'home.noClients' : 'home.noCoach'))).toBeInTheDocument()
  // The notes are the coach's alone, also before they have clients, and on a screen of their own.
  expect(screen.queryAllByRole('button', { name: t('notebook.title') }).length > 0).toBe(role === 'coach')
  expect(screen.queryByRole('heading', { name: t('notebook.title') })).toBeNull()
  // The billing plan is only in the menu.
  expect(screen.queryByText(t('billing.plans.free'))).not.toBeInTheDocument()
  expect(screen.queryByText(t('userMenu.signOut'))).not.toBeInTheDocument()
  await openMenu()
  expect(screen.getByRole('menu')).toHaveAccessibleDescription(/darmowy/)
  await userEvent.click(screen.getByRole('menuitem', { name: t('userMenu.signOut') }))
  expect(backend.signOut).toHaveBeenCalledOnce()
  expect(screen.queryByRole('group', { name: t('roleSwitch.label') })).not.toBeInTheDocument()
})

it('lets an admin switch to the other interface', async () => {
  signedInAs('coach', true)
  render(<App online />)
  expect(screen.getByRole('button', { name: t('roleSwitch.coach') })).toHaveAttribute('aria-pressed', 'true')
  await userEvent.click(screen.getByRole('button', { name: t('roleSwitch.coach') }))
  expect(backend.chooseRole).not.toHaveBeenCalled()
  await userEvent.click(screen.getByRole('button', { name: t('roleSwitch.client') }))
  expect(backend.chooseRole).toHaveBeenCalledWith({ role: 'client' })
})

it('keeps the admin’s switch on other screens, and says when switching fails', async () => {
  signedInAs('coach', true)
  backend.chooseRole.mockRejectedValue(new Error('offline'))
  window.history.replaceState(null, '', '/invite')
  render(<App online />)
  await userEvent.click(screen.getByRole('button', { name: t('roleSwitch.client') }))
  expect(await screen.findByRole('alert')).toHaveTextContent(t('chooseRole.failed'))
})

it('lists a coach’s clients', () => {
  signedInAs('coach')
  backend.queries['coachings:board'] = [card('u2', 'Marek'), card('u3', null, { hasPlan: false })]
  render(<App online />)
  // Whoever has no plan comes first, above the line.
  const [second, first] = screen.getAllByRole('listitem').filter((each) => each.dataset.id)
  expect(within(first!).getByRole('button', { name: 'Marek' })).toBeInTheDocument()
  expect(second).toHaveTextContent(t('home.noName'))
  expect(second).toHaveTextContent(t('home.noPlan'))
})

it('shows on each card how far the client is, and what the coach should do', async () => {
  signedInAs('coach')
  backend.queries['coachings:board'] = [
    card('u2', 'Marek', { step: 2, completed: 3, skipped: 1, all: 8, toReview: 1, remarks: { new: 2, current: 3, newest: 'Au' } }),
    card('u3', 'Ewa', { step: null, completed: 8, all: 8, toReview: 0 }),
    card('u4', 'Jan'),
  ]
  render(<App online />)
  const cardOf = (name: string) => within(screen.getByRole('button', { name }).closest('li')!)
  expect(cardOf('Marek').getByText('Cykl 2 z 4 Ukończone: 3 z 8 Pominięte: 1')).toHaveClass('sr-only')
  for (const text of ['Do sprawdzenia: 1', 'Nowe wiadomości: 2', 'Aktualne wiadomości: 3', '„Au”']) {
    expect(cardOf('Marek').getByText(text)).toBeInTheDocument()
  }
  expect(cardOf('Marek').queryByText(t('home.needsPlan'))).not.toBeInTheDocument()
  // Urgent whether or not everything is reviewed.
  expect(cardOf('Ewa').getByText(t('home.needsPlan'))).toBeInTheDocument()
  // Nothing completed, nothing to review.
  expect(screen.queryByRole('button', { name: 'Sprawdź: Jan' })).not.toBeInTheDocument()
  // A review comes before a new message.
  expect(screen.queryByRole('button', { name: 'Zobacz wiadomości: Marek' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Sprawdź: Marek' }))
  expect(window.location.pathname).toBe('/clients/u2/review')
})

it('ranks the badges on a card and gives a button only to the most important one', async () => {
  signedInAs('coach')
  backend.queries['coachings:board'] = [
    card('u2', 'Marek', { step: 2, completed: 3, all: 8, toReview: 1, remarks: { new: 0, current: 2, newest: null } }),
    card('u3', 'Ewa', { step: null, completed: 8, all: 8, toReview: 2 }),
    card('u4', 'Jan', { step: 1, isStepEmpty: true, remarks: { new: 0, current: 1, newest: null } }),
    card('u5', 'Ola', { step: 3, completed: 5, all: 8, remarks: { new: 1, current: 3, newest: 'Au' } }),
    card('u6', 'Kuba', { hasPlan: false }),
  ]
  render(<App online />)
  const cardOf = (name: string) => within(screen.getByRole('button', { name }).closest('li')!)
  const badges = (name: string) =>
    cardOf(name).getAllByRole('button', { expanded: false }).map((badge) => badge.getAttribute('aria-label'))
  expect(badges('Marek')).toEqual(['Do sprawdzenia: 1', 'Aktualne wiadomości: 2'])
  expect(badges('Ewa')).toEqual([t('home.needsPlan'), 'Do sprawdzenia: 2'])
  expect(badges('Jan')).toEqual([t('home.emptyWeek'), 'Aktualne wiadomości: 1'])
  for (const [name, action] of [
    ['Marek', 'home.actions.review'],
    ['Ewa', 'home.actions.plan'],
    ['Jan', 'home.actions.week'],
    ['Ola', 'home.actions.remarks_one'],
    ['Kuba', 'home.actions.plan'],
  ] as const) {
    const buttons = cardOf(name).getAllByRole('button', { name: new RegExp(`: ${name}$`) })
    expect(buttons.map((button) => button.textContent)).toContain(t(action))
    expect(buttons).toHaveLength(3) // the settings, the grip and the one action
  }
  expect(screen.queryByRole('button', { name: `${t('home.actions.review')}: Ewa` })).not.toBeInTheDocument()

  // A badge explains itself, and closes again.
  const badge = cardOf('Ewa').getByRole('button', { name: t('home.needsPlan') })
  await userEvent.click(badge)
  expect(badge).toHaveAttribute('aria-expanded', 'true')
  expect(badge).toHaveAccessibleDescription(new RegExp(t('home.needsPlanTip')))
  expect(window.location.pathname).not.toMatch(/^\/clients\//)
  await userEvent.click(document.body)
  expect(badge).toHaveAttribute('aria-expanded', 'false')

  await userEvent.click(cardOf('Ola').getByRole('button', { name: 'Zobacz wiadomość: Ola' }))
  expect(window.location.pathname).toBe('/clients/u5/remarks')
})

it('prepares a plan for someone who hasn’t joined yet', async () => {
  signedInAs('coach')
  backend.mutate.mockResolvedValue('p9')
  render(<App online />)
  await userEvent.click(screen.getByRole('button', { name: new RegExp(`^${t('home.addClient')}`) }))
  await userEvent.type(screen.getByLabelText(t('plans.name')), 'Kasia')
  await userEvent.click(screen.getByRole('button', { name: t('client.save') }))
  expect(backend.mutate).toHaveBeenLastCalledWith('programs:createTemplate', { name: 'Kasia' })
  expect(window.location.pathname).toBe('/plans/p9')
})

it('has a pane for coaches with a list of clients, which folds away and can be only icons', async () => {
  signedInAs('coach')
  backend.queries['coachings:clients'] = [{ id: 'u2', name: 'Marek' }, { id: 'u3', name: 'Ewa' }]
  const { unmount } = render(<App online />)
  const pane = () => within(screen.getAllByRole('navigation', { name: t('nav.title') })[0]!)
  await userEvent.click(pane().getByRole('button', { name: t('nav.open') }))
  await userEvent.click(pane().getByRole('button', { name: 'Marek' }))
  expect(window.location.pathname).toBe('/clients/u2/plan')
  await userEvent.click(pane().getByRole('button', { name: t('nav.clientList') }))
  // The open client stays, with their parts.
  expect(pane().getByRole('button', { name: 'Marek' })).toBeInTheDocument()
  expect(pane().queryByRole('button', { name: 'Ewa' })).not.toBeInTheDocument()
  // Open or closed, it stays as it was left.
  unmount()
  render(<App online />)
  await userEvent.click(pane().getByRole('button', { name: t('nav.close') }))
  expect(pane().getByRole('button', { name: t('nav.open') })).toBeInTheDocument()
})

it('leads from the old address of the reviews to the clients', async () => {
  signedInAs('coach')
  window.history.replaceState(null, '', '/reviews')
  const steps = window.history.length
  render(<App online />)
  await waitFor(() => expect(window.location.pathname).toBe('/'))
  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('home.clients'))
  // Without a step back to the old one.
  expect(window.history.length).toBe(steps)
})

describe('a client’s navigation', () => {
  const navigations = () => screen.getAllByRole('navigation', { name: t('nav.title') })
  /** The header's, and the footer's for a phone: styles, which these tests don't have, hide one of them. */
  const places = () => navigations().map((each) => within(each).getAllByRole('button').map((button) => button.textContent))
  const marked = () => navigations().map((each) => within(each).getAllByRole('button').find((button) => button.hasAttribute('aria-current'))?.textContent)
  const open = (path: string, queries: object = {}) => {
    signedInAs('client')
    Object.assign(backend.queries, { 'coachings:coach': { name: 'Jan' } }, queries)
    window.history.replaceState(null, '', path)
    return render(<App online />)
  }

  it('has three places, without a way for coaches', async () => {
    open('/')
    expect(places()).toEqual([['Trening', 'Postępy', 'Kontakt'], ['Trening', 'Postępy', 'Kontakt']])
    expect(marked()).toEqual(['Trening', 'Trening'])
    await userEvent.click(within(navigations()[0]!).getByRole('button', { name: 'Postępy' }))
    expect(window.location.pathname).toBe('/measurements')
    expect(marked()).toEqual(['Postępy', 'Postępy'])
    await userEvent.click(within(navigations()[1]!).getByRole('button', { name: 'Kontakt' }))
    expect(window.location.pathname).toBe('/remarks')
    await openMenu()
    expect(screen.queryByRole('menuitem', { name: t('home.invite') })).not.toBeInTheDocument()
  })

  it('stays marked on every page of a place, which are tabs that take each other’s place', async () => {
    open('/measurements')
    const steps = window.history.length
    for (const [name, path] of [['Ciało', '/body'], ['Testy', '/tests'], ['Cele', '/goals'], ['Pomiary', '/measurements']] as const) {
      const tab = () => within(screen.getByRole('navigation', { name: 'Postępy' })).getByRole('button', { name })
      await userEvent.click(tab())
      expect(window.location.pathname).toBe(path)
      expect(tab()).toHaveAttribute('aria-current', 'page')
      expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Postępy')
      expect(marked()).toEqual(['Postępy', 'Postępy'])
    }
    expect(window.history.length).toBe(steps)
  })

  it('says on Contact that the weekly report is due, only to those with a coach', () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-10T19:15') })
    try {
      const due = { 'reports:mine': { report: null, last: null } }
      open('/', due)
      expect(screen.getAllByRole('button', { name: 'Kontakt, czeka: 1' })).toHaveLength(2)
      cleanup()
      open('/', { ...due, 'coachings:coach': null })
      expect(screen.queryByRole('button', { name: /czeka/ })).not.toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('leaves the phone’s footer to a form, and is nowhere beside an invitation', () => {
    open('/report', { 'reports:mine': { report: null, last: null } })
    expect(navigations()).toHaveLength(1)
    cleanup()
    open('/join/abc123', { 'invitations:open': { coachName: 'Jan', status: 'open' } })
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })
})

it('names a client’s coach', () => {
  signedInAs('client')
  backend.queries['coachings:coach'] = { name: 'Jan Nowak' }
  render(<App online />)
  expect(screen.getByText('Jan Nowak')).toBeInTheDocument()
})

describe('inviting', () => {
  const LINK = 'http://localhost:3000/join/abc123'

  it('shows the link and its QR code, copies the link, and goes back', async () => {
    const user = userEvent.setup()
    signedInAs('coach')
    render(<App online />)
    await openMenu()
    await user.click(screen.getByRole('menuitem', { name: t('home.invite') }))
    expect(screen.getByRole('img', { name: t('invite.qrLabel') })).toBeInTheDocument()
    expect(screen.getByText(LINK)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: t('invite.copy') }))
    expect(await screen.findByRole('status')).toHaveTextContent(t('invite.copied'))
    expect(await navigator.clipboard.readText()).toBe(LINK)

    await user.click(inPage().getByRole('button', { name: t('client.back') }))
    await waitFor(() => expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('home.clients')))
  })

  it('says when the link could not be copied', async () => {
    const user = userEvent.setup()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('denied'))
    signedInAs('coach')
    window.history.replaceState(null, '', '/invite')
    render(<App online />)
    await user.click(screen.getByRole('button', { name: t('invite.copy') }))
    expect(await screen.findByRole('alert')).toHaveTextContent(t('invite.copyFailed'))
  })

  it('makes the invitation on the first visit, and offers a retry when that fails', async () => {
    signedInAs('coach')
    backend.queries['invitations:mine'] = null
    backend.mutate.mockRejectedValue(new Error('offline'))
    window.history.replaceState(null, '', '/invite')
    render(<App online />)
    expect(await screen.findByRole('alert')).toHaveTextContent(t('invite.failed'))
    expect(backend.mutate).toHaveBeenCalledOnce()
    await userEvent.click(screen.getByRole('button', { name: t('invite.retry') }))
    expect(backend.mutate.mock.calls.map(([name]) => name)).toEqual(['invitations:create', 'invitations:create'])
  })

  it('warns before replacing the link', async () => {
    signedInAs('coach')
    window.history.replaceState(null, '', '/invite')
    render(<App online />)
    await userEvent.click(screen.getByRole('button', { name: t('invite.replace') }))
    expect(screen.getByRole('alert')).toHaveTextContent(t('invite.replaceWarning'))
    expect(backend.mutate).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: t('invite.replace') }))
    expect(backend.mutate).toHaveBeenCalledWith('invitations:replace', undefined)
    expect(await screen.findByRole('button', { name: t('invite.copy') })).toBeInTheDocument()
  })

  it('is for coaches only', () => {
    signedInAs('client')
    window.history.replaceState(null, '', '/invite')
    render(<App online />)
    expect(screen.queryByRole('img')).not.toBeInTheDocument()
  })
})

describe('an invitation', () => {
  const invitedBy = (coachName: string | null, status: string) => {
    window.history.replaceState(null, '', '/join/abc123')
    backend.queries['invitations:open'] = { coachName, status }
  }

  it('says who invites and offers Google to someone signed out', async () => {
    invitedBy('Jan Nowak', 'open')
    render(<App online />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Jan Nowak zaprasza Cię do treningów')
    await userEvent.click(screen.getByRole('button', { name: t('signIn.google') }))
    expect(backend.signIn).toHaveBeenCalledOnce()
  })

  it('lets a new user join without choosing a role first', async () => {
    signedInAs(null)
    invitedBy('Jan Nowak', 'open')
    render(<App online />)
    await userEvent.click(screen.getByRole('button', { name: t('join.accept') }))
    expect(backend.mutate).toHaveBeenCalledWith('invitations:accept', { code: 'abc123' })
  })

  it('offers another try when joining fails', async () => {
    signedInAs('client')
    invitedBy('Jan Nowak', 'open')
    backend.mutate.mockRejectedValue(new Error('offline'))
    render(<App online />)
    await userEvent.click(screen.getByRole('button', { name: t('join.accept') }))
    expect(await screen.findByRole('alert')).toHaveTextContent(t('join.failed'))
    expect(screen.getByRole('button', { name: t('join.accept') })).toBeEnabled()
  })

  it('opens the app for someone who already joined', () => {
    signedInAs('client')
    invitedBy('Jan Nowak', 'joined')
    render(<App online />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Cześć, Ola!')
    expect(window.location.pathname).toBe('/')
  })

  it.each(['forClients', 'hasOtherCoach', 'coachIsFull'] as const)('explains why it cannot be accepted: %s', async (status) => {
    signedInAs('client')
    invitedBy(null, status)
    render(<App online />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('join.titleNoName'))
    expect(screen.getByText(t(`join.${status}`))).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('join.accept') })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: t('join.home') }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Cześć, Ola!')
  })

  it('says when the link no longer works', () => {
    window.history.replaceState(null, '', '/join/old')
    backend.queries['invitations:open'] = null
    render(<App online />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('join.invalidTitle'))
  })
})

describe('the user’s menu', () => {
  const items = () => screen.getAllByRole('menuitem')

  it('goes by the first name', () => {
    signedInAs('client')
    render(<App online />)
    expect(menuButton()).toHaveAccessibleName(`${t('userMenu.label')}: Ola`)
    expect(menuButton()).not.toHaveTextContent('Nowak')
  })

  it('shows the Google picture, and the first letter when it doesn’t load', () => {
    signedInAs('client')
    backend.queries['users:me'] = { ...(backend.queries['users:me'] as object), picture: 'https://example.com/ola.jpg' }
    render(<App online />)
    const picture = menuButton().querySelector('img')!
    expect(picture).toHaveAttribute('src', 'https://example.com/ola.jpg')
    fireEvent.error(picture)
    expect(menuButton().querySelector('img')).toBeNull()
    expect(menuButton()).toHaveTextContent('OOla')
  })

  it('has a name for someone without one', () => {
    signedInAs('client')
    backend.queries['users:me'] = { ...(backend.queries['users:me'] as object), name: null, firstName: null }
    render(<App online />)
    expect(screen.getByRole('button', { name: t('userMenu.label') })).toBeInTheDocument()
  })

  it('works with the keyboard', async () => {
    signedInAs('coach')
    render(<App online />)
    menuButton().focus()
    await userEvent.keyboard('{Enter}')
    expect(menuButton()).toHaveAttribute('aria-expanded', 'true')
    expect(items()[0]).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}')
    expect(items()[1]).toHaveFocus()
    await userEvent.keyboard('{ArrowDown}{ArrowDown}')
    expect(items()[0]).toHaveFocus()
    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(menuButton()).toHaveFocus()
  })

  it('closes on a click beside it', async () => {
    signedInAs('coach')
    render(<App online />)
    await openMenu()
    await userEvent.click(screen.getByRole('heading', { level: 1 }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  describe('with a video of an exercise on the device', () => {
    const exerciseId = 'e1' as Id<'exercises'>
    const signOut = () => screen.getByRole('menuitem', { name: t('userMenu.signOut') })
    const leave = () => !window.dispatchEvent(new Event('beforeunload', { cancelable: true }))
    const show = async () => {
      signedInAs('client')
      render(<App online />)
      act(() => chooseVideo({ exerciseId, clientId: 'u1' as Id<'users'>, name: 'RDL', file: fileOf(17) }))
      await openMenu()
    }
    afterEach(() => act(() => discardUploads()))

    it.each(['unsent', 'sending'] as const)('signs out only on a second press, and forgets it (%s)', async (state) => {
      const now = vi.spyOn(performance, 'now').mockReturnValue(1000)
      await show()
      const never = () => new Promise<never>(() => {})
      if (state === 'sending') act(() => void sendUpload(exerciseId, { start: never, attach: never, remove: never }))
      expect(screen.queryByText(t(`recordings.lost.${state}`))).not.toBeInTheDocument()
      await userEvent.click(signOut())
      expect(backend.signOut).not.toHaveBeenCalled()
      expect(signOut()).toHaveAccessibleDescription(t(`recordings.lost.${state}`))
      // A double press isn't an answer.
      await userEvent.click(signOut())
      expect(backend.signOut).not.toHaveBeenCalled()
      expect(leave()).toBe(true)
      now.mockReturnValue(1000 + ARMED_AFTER)
      await userEvent.click(signOut())
      expect(backend.signOut).toHaveBeenCalledOnce()
      expect(leave()).toBe(false)
      now.mockRestore()
    })
  })

  it('leaves the settings when signing out there', async () => {
    signedInAs('coach')
    window.history.replaceState(null, '', '/settings')
    render(<App online />)
    await openMenu()
    await userEvent.click(items().at(-1)!)
    expect(backend.signOut).toHaveBeenCalledOnce()
    expect(window.location.pathname).toBe('/')
  })
})

describe('settings', () => {
  // From the menu when signed in, from the settings button otherwise.
  const open = async () => {
    if (backend.auth.isAuthenticated) {
      await openMenu()
      await userEvent.click(screen.getByRole('menuitem', { name: t('settings.title') }))
    } else await userEvent.click(screen.getByRole('button', { name: t('settings.title') }))
  }

  it('switches every text to the chosen language and remembers it', async () => {
    signedInAs('coach')
    const { unmount } = render(<App online />)
    await open()
    expect(screen.getByRole('button', { name: 'Polski', pressed: true })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'English', pressed: false }))
    expect(screen.getByRole('button', { name: 'English', pressed: true })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Settings')
    expect(document.documentElement).toHaveAttribute('lang', 'en')
    expect(loadLanguage()).toBe('en')
    unmount()

    window.history.replaceState(null, '', '/')
    render(<App online />)
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('My clients')
  })

  it('let a coach choose how effort is shown, and nobody else', async () => {
    signedInAs('coach')
    Object.assign(backend.queries['users:me'] as object, { effortScale: 'rpe' })
    window.history.replaceState(null, '', '/settings')
    const { unmount } = render(<App online />)
    const scale = () => within(screen.getByRole('group', { name: t('settings.effort') }))
    expect(scale().getByRole('button', { pressed: true })).toHaveTextContent('RPE')
    backend.mutate.mockRejectedValueOnce(new Error('offline'))
    await userEvent.click(scale().getByRole('button', { name: 'RIR' }))
    expect(backend.mutate).toHaveBeenLastCalledWith('users:setEffortScale', { scale: 'rir' })
    expect(await screen.findByRole('alert')).toHaveTextContent(t('client.failed'))
    unmount()
    signedInAs('client')
    render(<App online />)
    expect(screen.getByRole('group', { name: t('settings.language') })).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: t('settings.effort') })).not.toBeInTheDocument()
  })

  it('returns to the screen it was opened from, also for someone signed out', async () => {
    window.history.replaceState(null, '', '/join/abc123')
    backend.queries['invitations:open'] = { coachName: 'Jan Nowak', status: 'open' }
    render(<App online />)
    await open()
    await userEvent.click(inPage().getByRole('button', { name: t('client.back') }))
    expect(await screen.findByRole('heading', { name: /Jan Nowak/ })).toBeInTheDocument()
  })

  it('goes home when opened by its address', async () => {
    signedInAs('client')
    window.history.replaceState(null, '', '/settings')
    render(<App online />)
    await userEvent.click(inPage().getByRole('button', { name: t('client.back') }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Cześć, Ola!')
  })

  it('keeps the admin’s switch', () => {
    signedInAs('coach', true)
    window.history.replaceState(null, '', '/settings')
    render(<App online />)
    expect(screen.getByRole('group', { name: t('roleSwitch.label') })).toBeInTheDocument()
  })
})

describe('an app left open past midnight on Sunday', () => {
  afterEach(() => vi.useRealTimers())

  it.each([
    ['a client’s main screen', 'client', '/', 'trainings:ofClient'],
    ['the coach’s cards', 'coach', '/', 'coachings:board'],
    ['a client’s page', 'coach', '/clients/u2', 'trainings:ofClient'],
  ] as const)('goes on to the new week on %s', (_, role, path, query) => {
    vi.useFakeTimers({ now: new Date(2027, 0, 10, 23, 59, 50) })
    signedInAs(role)
    window.history.replaceState(null, '', path)
    render(<App online />)
    expect(backend.asked[query]).toMatchObject({ weekStart: '2027-01-04' })
    act(() => vi.advanceTimersByTime(60_000))
    expect(backend.asked[query]).toMatchObject({ weekStart: '2027-01-11' })
  })
})

describe('a coach’s clients', () => {
  beforeEach(() => {
    signedInAs('coach')
    backend.queries['coachings:board'] = [card('u2', 'Marek')]
    backend.queries['trainings:ofClient'] = null
  })

  it('opens a client’s page from the list, and goes back', async () => {
    render(<App online />)
    await userEvent.click(screen.getByRole('button', { name: 'Marek' }))
    expect(window.location.pathname).toBe('/clients/u2/plan')
    expect(screen.getByText(t('client.notFound'))).toBeInTheDocument()
    await userEvent.click(inPage().getByRole('button', { name: t('client.back') }))
    expect(await screen.findByRole('button', { name: 'Marek' })).toBeInTheDocument()
  })

  it('opens every screen from its top, and leaves the place to the browser when going back', async () => {
    render(<App online />)
    await userEvent.click(within(screen.getAllByRole('navigation')[0]!).getByRole('button', { name: t('plans.title') }))
    expect(window.location.pathname).toBe('/plans')
    expect(window.scrollTo).toHaveBeenCalledExactlyOnceWith(0, 0)
    window.history.back()
    await waitFor(() => expect(window.location.pathname).toBe('/'))
    expect(window.scrollTo).toHaveBeenCalledOnce()
  })

  it('leads from a card’s button to the part it is about', async () => {
    backend.queries['coachings:board'] = [
      card('u2', 'Marek', { step: null }),
      card('u3', 'Ewa', { hasPlan: false }),
      card('u4', 'Jan', { isStepEmpty: true }),
    ]
    for (const [name, action, id] of [['Marek', 'plan', 'u2'], ['Ewa', 'plan', 'u3'], ['Jan', 'week', 'u4']] as const) {
      const { unmount } = render(<App online />)
      await userEvent.click(screen.getByRole('button', { name: `${t(`home.actions.${action}`)}: ${name}` }))
      expect(window.location.pathname).toBe(`/clients/${id}/plan`)
      // From its top, however far down the card was.
      expect(window.scrollTo).toHaveBeenLastCalledWith(0, 0)
      vi.mocked(window.scrollTo).mockClear()
      unmount()
      window.history.replaceState(null, '', '/')
    }
  })

  describe('has a navigation of its own', () => {
    // A page of the client has tabs besides them.
    const pane = () => within(screen.getAllByRole('navigation', { name: t('nav.title') })[0]!)
    const footer = () => within(screen.getAllByRole('navigation').at(-1)!)
    const PLAN = 'Plan, czeka: 1'
    const CONTACT = 'Kontakt, czeka: 2'
    beforeEach(() => {
      localStorage.setItem('kinora:pane', 'open')
      backend.queries['coachings:clients'] = [{ id: 'u2', name: 'Marek' }, { id: 'u3', name: 'Ewa' }]
      backend.queries['comments:freshCount'] = 2
      // One of them is of another client.
      backend.queries['reviews:queue'] = [{ id: 's1', clientId: 'u2' }, { id: 's2', clientId: 'u3' }]
      window.history.replaceState(null, '', '/clients/u2')
    })

    it('in the pane, under their name, among the usual items', async () => {
      render(<App online />)
      const parts = () => within(pane().getByRole('list', { name: 'Marek' }))
      const names = () => parts().getAllByRole('button').map((each) => each.getAttribute('aria-label') ?? each.textContent)
      expect(names()).toEqual([PLAN, t('area.progress'), CONTACT])
      expect(parts().getByRole('button', { name: PLAN })).toHaveAttribute('aria-current', 'page')
      for (const name of ['Marek', 'Ewa', t('plans.title')]) expect(pane().getByRole('button', { name })).toBeInTheDocument()

      await userEvent.click(parts().getByRole('button', { name: CONTACT }))
      expect(window.location.pathname).toBe('/clients/u2/remarks')
      expect(parts().getByRole('button', { name: CONTACT })).toHaveAttribute('aria-current', 'page')
      window.history.back()
      await waitFor(() => expect(window.location.pathname).toBe('/clients/u2'))
      expect(parts().getByRole('button', { name: PLAN })).toHaveAttribute('aria-current', 'page')
    })

    it('leaves without a trace when the browser scrolls with a promise', async () => {
      // As Chrome does now; an effect that returned it would break the whole app on leaving.
      const scroll = vi.fn(() => Promise.resolve())
      Element.prototype.scrollIntoView = scroll as unknown as typeof Element.prototype.scrollIntoView
      try {
        render(<App online />)
        expect(scroll).toHaveBeenCalled()
        await userEvent.click(inPage().getByRole('button', { name: t('client.back') }))
        expect(window.location.pathname).toBe('/')
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('home.clients'))
      } finally {
        delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView
      }
    })

    it('as icons with names when the pane is folded', async () => {
      render(<App online />)
      await userEvent.click(pane().getByRole('button', { name: t('nav.close') }))
      const progress = within(pane().getByRole('list', { name: 'Marek' })).getByRole('button', { name: t('area.progress') })
      expect(progress).toHaveAttribute('title', t('area.progress'))
      expect(progress).toHaveTextContent('')
      await userEvent.click(progress)
      expect(window.location.pathname).toBe('/clients/u2/measurements')
    })

    it('alone in the footer of a phone, until going back to all clients', async () => {
      render(<App online />)
      const names = () => footer().getAllByRole('button').map((each) => each.getAttribute('aria-label') ?? each.textContent)
      expect(names()).toEqual([PLAN, t('area.progress'), CONTACT])
      backend.queries['weights:about'] = { id: 'u2', name: 'Marek', firstName: 'Marek' }
      await userEvent.click(footer().getByRole('button', { name: t('area.progress') }))
      expect(window.location.pathname).toBe('/clients/u2/measurements')
      // Not to the plan, where the browser's own button leads.
      await userEvent.click(inPage().getByRole('button', { name: t('client.back') }))
      expect(window.location.pathname).toBe('/')
      expect(names()).toEqual([t('nav.clients'), t('nav.plans'), t('nav.notes')])
    })

    it('with the number of notes that are due, not of those ticked, later or without a deadline', () => {
      const note = (id: string, at: number | null, isTicked = false) => ({ id, text: id, isTicked, at: 1, deadline: at === null ? null : { at, hasHour: true } })
      const now = Date.now()
      backend.queries['notebook:mine'] = {
        items: [note('a', now - 1), note('b', now - 5000), note('c', now + 60_000), note('d', null), note('e', now - 1, true)],
        hasMoreTicked: false,
        newestTickedAt: 1,
      }
      window.history.replaceState(null, '', '/notes')
      render(<App online />)
      const name = t('nav.waiting', { label: t('nav.notes'), number: 2 })
      expect(footer().getByRole('button', { name })).toHaveAttribute('aria-current', 'page')
      expect(screen.getByRole('heading', { level: 1, name: t('notebook.title') })).toBeInTheDocument()
    })

    it('with a plus on the new messages past the limit of the counting', () => {
      for (const [count, shown] of [[50, '50'], [51, '50+']] as const) {
        backend.queries['comments:freshCount'] = count
        const { unmount } = render(<App online />)
        for (const nav of [pane(), footer()]) {
          expect(nav.getByRole('button', { name: `Kontakt, czeka: ${shown}` })).toHaveTextContent(shown)
        }
        unmount()
      }
    })

    it('also during a review, which is about the plan', () => {
      backend.queries['reviews:pending'] = null
      window.history.replaceState(null, '', '/clients/u2/review')
      render(<App online />)
      expect(footer().getByRole('button', { name: PLAN })).toHaveAttribute('aria-current', 'true')
      expect(footer().getByRole('button', { name: t('area.progress') })).not.toHaveAttribute('aria-current')
    })
  })

  it('is not for clients', () => {
    signedInAs('client')
    window.history.replaceState(null, '', '/clients/u2')
    render(<App online />)
    expect(screen.queryByText(t('client.notFound'))).not.toBeInTheDocument()
    expect(screen.getByText(t('home.noCoach'))).toBeInTheDocument()
  })
})

describe('the weekly report', () => {
  it('has pages of its own for the client, and one below the client for the coach', () => {
    signedInAs('client')
    backend.queries['reports:mine'] = { report: null, last: null }
    backend.queries['reports:ofClient'] = { name: 'Ola', reports: [] }
    window.history.replaceState(null, '', '/report')
    const { unmount } = render(<App online />)
    expect(screen.getByRole('heading', { level: 1, name: t('report.title') })).toBeInTheDocument()
    unmount()
    window.history.replaceState(null, '', '/report/earlier')
    const earlier = render(<App online />)
    expect(screen.getByRole('heading', { level: 1, name: t('area.contact') })).toBeInTheDocument()
    earlier.unmount()

    signedInAs('coach')
    backend.queries['reports:ofClient'] = { name: 'Marek', reports: [] }
    window.history.replaceState(null, '', '/clients/u2/report')
    render(<App online />)
    expect(screen.getByRole('heading', { level: 1, name: 'Marek' })).toBeInTheDocument()
  })
})

describe('a client’s pages, for their coach', () => {
  const PROGRESS = [
    ['measurements', 'Pomiary', { 'weights:about': { id: 'u2', name: 'Marek', firstName: 'Marek' } }],
    ['body', 'Ciało', { 'body:sets': { name: 'Marek', hasCycle: false, time: 'week', bodyParts: [] } }],
    ['tests', 'Testy', { 'weights:about': { id: 'u2', name: 'Marek', firstName: 'Marek' }, 'tests:latest': [] }],
    ['goals', 'Cele', { 'goals:ofClient': { id: 'u2', name: 'Marek', current: [], hasReached: false } }],
  ] as const
  const CONTACT = [
    ['remarks', 'Wiadomości', { 'comments:remarksOf': { name: 'Marek', firstName: 'Marek', current: 0, settled: 0 } }],
    ['report', 'Raport', { 'reports:ofClient': { name: 'Marek', reports: [] } }],
    ['visits', 'Wizyty', { 'visits:about': { id: 'u2', name: 'Marek', firstName: 'Marek' } }],
  ] as const

  it.each([...PROGRESS.map((each) => ['Postępy', ...each] as const), ...CONTACT.map((each) => ['Kontakt', ...each] as const)])(
    'have in %s the page %s, with their name, the tabs and the part marked, also while it loads',
    (area, page, label, queries) => {
      signedInAs('coach')
      backend.queries['coachings:clients'] = [{ id: 'u2', name: 'Marek' }]
      window.history.replaceState(null, '', `/clients/u2/${page}`)
      const { rerender } = render(<App online />)
      const check = () => {
        expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Marek')
        const tabs = within(screen.getByRole('navigation', { name: area }))
        expect(tabs.getAllByRole('button').filter((each) => each.hasAttribute('aria-current')).map(({ textContent }) => textContent)).toEqual([label])
        for (const part of screen.getAllByRole('button', { name: area })) expect(part).toHaveAttribute('aria-current')
      }
      check()
      Object.assign(backend.queries, queries)
      rerender(<App online />)
      check()
    },
  )

  it('say in the tabs how many messages are new and answers got worse', () => {
    signedInAs('coach')
    Object.assign(backend.queries, CONTACT[0][2], {
      'coachings:clients': [{ id: 'u2', name: 'Marek' }],
      'comments:freshCount': 51,
      'reports:newest': { weekStart: '2027-01-04', worse: ['wellbeing', 'water'] },
    })
    window.history.replaceState(null, '', '/clients/u2/remarks')
    render(<App online />)
    const tabs = within(screen.getByRole('navigation', { name: 'Kontakt' }))
    expect(tabs.getByRole('button', { name: `Wiadomości, ${t('remarks.newCount', { number: '50+' })}` })).toHaveTextContent('50+')
    expect(tabs.getByRole('button', { name: `Raport, ${t('report.worseCount', { number: 2 })}` })).toHaveTextContent('2')
  })

  it('have the messages at the old address of the comments', () => {
    signedInAs('coach')
    Object.assign(backend.queries, CONTACT[0][2])
    window.history.replaceState(null, '', '/clients/u2/comments')
    render(<App online />)
    expect(screen.getByRole('button', { name: 'Wiadomości' })).toHaveAttribute('aria-current', 'page')
  })
})

it('a client without a coach reads their messages, but has no one to write to', () => {
  for (const coach of [{ name: 'Jan' }, null]) {
    signedInAs('client')
    backend.queries['coachings:coach'] = coach
    backend.queries['comments:remarksOf'] = { name: 'Ola', firstName: 'Ola', current: 0, settled: 0 }
    window.history.replaceState(null, '', '/remarks')
    render(<App online />)
    expect(screen.getByText(t('remarks.noCurrent'))).toBeInTheDocument()
    expect(screen.queryByLabelText(t('remarks.yours')) !== null).toBe(coach !== null)
    cleanup()
  }
})

// Else it would hold a new version back until the app is closed.
describe('a kept draft that nobody can get back to is forgotten', () => {
  const openReview = () => {
    window.history.replaceState(null, '', '/clients/u2/review')
    const pending = { id: 'u2', name: 'Marek', steps: [], endurance: [], changes: [], cycleFrom: '2026-01-01', programFrom: '' }
    Object.assign(backend.queries, { 'reviews:pending': pending, 'comments:fresh': [], 'coachings:clients': [{ id: 'u2', name: 'Marek' }] })
    return render(<App online />)
  }
  const remarks = () => screen.getByLabelText(t('review.remarks'))
  /** A half-written review, left for the coach's main screen. */
  const writeReview = () => {
    signedInAs('coach')
    const { rerender } = openReview()
    fireEvent.change(remarks(), { target: { value: 'X' } })
    act(() => {
      window.history.replaceState(null, '', '/')
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(screen.queryByLabelText(t('review.remarks'))).not.toBeInTheDocument()
    expect(hasUnsaved()).toBe(true)
    return () => rerender(<App online />)
  }
  afterEach(() => {
    cleanup()
    vi.useRealTimers()
    signedInAs('client')
    backend.queries['users:me'] = { ...(backend.queries['users:me'] as object), id: 'nobody' }
    render(<App online />)
    expect(hasUnsaved()).toBe(false)
  })

  it('once signed out', async () => {
    writeReview()
    let signedOut = () => {}
    backend.signOut.mockReturnValue(new Promise<void>((resolve) => (signedOut = resolve)))
    await openMenu()
    await userEvent.click(screen.getByRole('menuitem', { name: t('userMenu.signOut') }))
    // The screens are still there until then.
    expect(hasUnsaved()).toBe(true)
    await act(async () => signedOut())
    expect(hasUnsaved()).toBe(false)
  })

  it('once someone else is signed in, but not when the same person is again', () => {
    const refresh = writeReview()
    const signedIn = { ...backend.queries }
    // Connecting anew, signed out for a moment, and loading.
    backend.auth = { isLoading: true, isAuthenticated: false }
    refresh()
    backend.auth = { isLoading: false, isAuthenticated: false }
    refresh()
    backend.auth = { isLoading: false, isAuthenticated: true }
    for (const queries of [{}, { 'users:me': null, 'coachings:clients': [] }, signedIn]) {
      backend.queries = queries
      refresh()
      expect(hasUnsaved()).toBe(true)
    }
    signedInAs('client')
    backend.queries['users:me'] = { ...(backend.queries['users:me'] as object), id: 'u9' }
    refresh()
    expect(hasUnsaved()).toBe(false)
  })

  it('of a review once the client is gone, but not while the clients are loading', () => {
    const refresh = writeReview()
    backend.queries['coachings:clients'] = undefined
    refresh()
    expect(hasUnsaved()).toBe(true)
    backend.queries['coachings:clients'] = [{ id: 'u3', name: 'Ewa' }]
    refresh()
    expect(hasUnsaved()).toBe(false)
  })

  it('of a review once the client is gone, also when finishing it fails for that', async () => {
    signedInAs('coach')
    const { rerender } = openReview()
    fireEvent.change(remarks(), { target: { value: 'X' } })
    let refuse = (_: Error) => {}
    backend.mutate.mockReturnValueOnce(new Promise((_, reject) => (refuse = reject)))
    await userEvent.click(screen.getByRole('button', { name: t('review.finish') }))
    Object.assign(backend.queries, { 'coachings:clients': [], 'reviews:pending': null })
    rerender(<App online />)
    await act(async () => refuse(new Error('NOT_YOUR_CLIENT')))
    expect(hasUnsaved()).toBe(false)
  })

  it('of a review, not when more clients are there than are listed', () => {
    const refresh = writeReview()
    backend.queries['coachings:clients'] = Array.from({ length: 200 }, (_, index) => ({ id: `c${index}`, name: null }))
    refresh()
    expect(hasUnsaved()).toBe(true)
  })

  it('of a weekly report once its time is over, on any screen', () => {
    vi.useFakeTimers({ now: new Date('2027-01-13T23:59') })
    signedInAs('client')
    const answers = { wellbeing: 'good', recovery: 'mostly', sleepDuration: 7, sleepQuality: 'deep', diet: 'fullDiet', water: 2, digestion: 'fine' }
    backend.queries['reports:mine'] = { report: { answers, digestionDetails: '', remark: 'A' }, last: null }
    window.history.replaceState(null, '', '/report')
    const { unmount } = render(<App online />)
    for (let card = 0; card < 3; card++) fireEvent.click(screen.getByRole('button', { name: t('report.next') }))
    fireEvent.change(screen.getByLabelText(t('report.remark')), { target: { value: 'AB' } })
    unmount()
    window.history.replaceState(null, '', '/remarks')
    render(<App online />)
    expect(hasUnsaved()).toBe(true)
    act(() => void vi.advanceTimersByTime(2 * 60_000))
    expect(hasUnsaved()).toBe(false)
  })
})

describe('the way back in the header of a phone', () => {
  const back = () => header().queryByRole('button', { name: t('client.back') })
  const home = () => header().queryByRole('button', { name: t('nav.home') })
  const logo = () => header().getByRole('button', { name: t('appTitle') })
  const open = (role: 'coach' | 'client', path: string) => {
    signedInAs(role)
    window.history.replaceState(null, '', path)
    return render(<App online />)
  }

  it.each([
    ['coach', '/'], ['coach', '/plans'], ['client', '/'], ['client', '/measurements'], ['client', '/body/points'], ['client', '/remarks'], ['client', '/report/earlier'],
  ] as const)('is not there on the main screen of a %s, %s, which has the logo', (role, path) => {
    signedInAs(role)
    backend.queries['plans:mine'] = []
    window.history.replaceState(null, '', path)
    render(<App online />)
    expect(back()).not.toBeInTheDocument()
    expect(home()).not.toBeInTheDocument()
    expect(logo()).not.toHaveClass('max-md:hidden')
  })

  it('takes the place of the logo deeper in the app, and does what the page’s own does', async () => {
    open('client', '/')
    await userEvent.click(header().getByRole('button', { name: new RegExp(t('userMenu.label')) }))
    await userEvent.click(screen.getByRole('menuitem', { name: t('settings.title') }))
    expect(logo()).toHaveClass('max-md:hidden')
    expect(inPage().getByRole('button', { name: t('client.back') })).toHaveClass('max-md:hidden')
    await userEvent.click(back()!)
    await waitFor(() => expect(window.location.pathname).toBe('/'))
    expect(back()).not.toBeInTheDocument()
    expect(logo()).not.toHaveClass('max-md:hidden')
  })

  it('has the way home beside it', async () => {
    open('client', '/settings')
    await userEvent.click(home()!)
    expect(window.location.pathname).toBe('/')
    expect(home()).not.toBeInTheDocument()
  })

  it('is there while the screen still waits for the server, and works', async () => {
    signedInAs('client')
    backend.queries['trainings:ofClient'] = undefined
    window.history.replaceState(null, '', '/trainings/a')
    render(<App online />)
    expect(inPage().getByRole('status')).toHaveTextContent(t('backend.connecting'))
    await userEvent.click(back()!)
    expect(window.location.pathname).toBe('/')
  })

  it('is not there while a main screen or an invitation waits', () => {
    backend.auth = { isLoading: true, isAuthenticated: false }
    for (const path of ['/', '/join/abc123']) {
      window.history.replaceState(null, '', path)
      render(<App online />)
      expect(back()).not.toBeInTheDocument()
      cleanup()
    }
  })
})
