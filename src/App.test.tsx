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
  completedThisWeek: 0,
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
  // The notebook is the coach's alone, also before they have clients.
  expect(screen.queryByRole('heading', { name: t('notebook.title') }) !== null).toBe(role === 'coach')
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
  const [first, second] = screen.getAllByRole('listitem')
  expect(within(first!).getByRole('button', { name: 'Marek' })).toBeInTheDocument()
  expect(second).toHaveTextContent(t('home.noName'))
  expect(second).toHaveTextContent(t('home.noPlan'))
})

it('shows on each card how far the client is, and what the coach should do', async () => {
  signedInAs('coach')
  backend.queries['coachings:board'] = [
    card('u2', 'Marek', { step: 2, completed: 3, skipped: 1, all: 8, completedThisWeek: 2, toReview: 1, remarks: { new: 2, current: 3, newest: 'Au' } }),
    card('u3', 'Ewa', { step: null, completed: 8, all: 8, toReview: 0 }),
    card('u4', 'Jan'),
  ]
  render(<App online />)
  const cardOf = (name: string) => within(screen.getByRole('button', { name }).closest('li')!)
  for (const text of ['Runda 2 z 4', 'Ukończone: 3 z 8', 'Pominięte: 1', 'Do sprawdzenia: 1', 'Nowe uwagi: 2', 'Aktualne uwagi: 3', '„Au”']) {
    expect(cardOf('Marek').getByText(text)).toBeInTheDocument()
  }
  expect(cardOf('Marek').queryByText(t('home.needsPlan'))).not.toBeInTheDocument()
  // Urgent whether or not everything is reviewed.
  expect(cardOf('Ewa').getByText(t('home.needsPlan'))).toBeInTheDocument()
  // Nothing completed, nothing to review.
  expect(screen.queryByRole('button', { name: 'Sprawdź: Jan' })).not.toBeInTheDocument()
  // A new remark takes the button from the review.
  expect(screen.queryByRole('button', { name: 'Sprawdź: Marek' })).not.toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: t('home.spans.week') }))
  expect(cardOf('Marek').getByText('Ukończone: 2')).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: 'Zobacz uwagi: Marek' }))
  expect(window.location.pathname).toBe('/clients/u2/remarks')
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
  expect(badges('Marek')).toEqual(['Do sprawdzenia: 1', 'Aktualne uwagi: 2'])
  expect(badges('Ewa')).toEqual([t('home.needsPlan'), 'Do sprawdzenia: 2'])
  expect(badges('Jan')).toEqual([t('home.emptyWeek'), 'Aktualne uwagi: 1'])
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

  await userEvent.click(cardOf('Ola').getByRole('button', { name: 'Zobacz uwagę: Ola' }))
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
  expect(window.location.pathname).toBe('/clients/u2')
  await userEvent.click(pane().getByRole('button', { name: t('nav.clientList') }))
  // The open client stays, with their parts.
  expect(pane().getByRole('button', { name: 'Marek' })).toBeInTheDocument()
  expect(pane().queryByRole('button', { name: 'Ewa' })).not.toBeInTheDocument()
  await userEvent.click(pane().getByRole('button', { name: t('home.invite') }))
  expect(window.location.pathname).toBe('/invite')
  // Open or closed, it stays as it was left.
  unmount()
  render(<App online />)
  await userEvent.click(pane().getByRole('button', { name: t('nav.close') }))
  expect(pane().getByRole('button', { name: t('nav.open') })).toBeInTheDocument()
})

it('leads through the reviews waiting, and shows how many there are', async () => {
  signedInAs('coach')
  backend.queries['reviews:queue'] = [{ id: 's1', clientId: 'u2' }, { id: 's2', clientId: 'u3' }]
  backend.queries['reviews:pending'] = null
  const { rerender } = render(<App online />)
  const [link] = screen.getAllByRole('button', { name: `${t('review.title')}, czeka: 2` })
  await userEvent.click(link!)
  expect(window.location.pathname).toBe('/reviews')
  backend.queries['reviews:queue'] = []
  rerender(<App online />)
  expect(screen.getByText(t('review.none'))).toBeInTheDocument()
  expect(screen.queryByRole('button', { name: /czeka/ })).not.toBeInTheDocument()
})

it('starts the next review at its top, also when it is there before the answer', async () => {
  signedInAs('coach')
  backend.queries['reviews:queue'] = [{ id: 's1', clientId: 'u2' }, { id: 's2', clientId: 'u3' }]
  backend.queries['reviews:pending'] = { id: 'u2', name: 'Marek', steps: [], endurance: [], changes: [], cycleFrom: '2026-01-01', programFrom: '' }
  backend.queries['comments:fresh'] = []
  window.history.replaceState(null, '', '/reviews')
  const { rerender } = render(<App online />)
  let answer = () => {}
  backend.mutate.mockReturnValueOnce(new Promise<null>((resolve) => (answer = () => resolve(null))))
  await userEvent.click(screen.getByRole('button', { name: t('review.finishWell') }))
  backend.queries['reviews:queue'] = [{ id: 's2', clientId: 'u3' }]
  rerender(<App online />)
  vi.mocked(window.scrollTo).mockClear()
  await act(async () => answer())
  expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
  expect(window.location.pathname).toBe('/reviews')
})

it('has no such navigation for clients', () => {
  signedInAs('client')
  render(<App online />)
  expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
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
    await user.click(screen.getByRole('button', { name: t('home.invite') }))
    expect(screen.getByRole('img', { name: t('invite.qrLabel') })).toBeInTheDocument()
    expect(screen.getByText(LINK)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: t('invite.copy') }))
    expect(await screen.findByRole('status')).toHaveTextContent(t('invite.copied'))
    expect(await navigator.clipboard.readText()).toBe(LINK)

    await user.click(screen.getByRole('button', { name: t('invite.back') }))
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(t('home.clients'))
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
    await userEvent.keyboard('{ArrowDown}')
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
    await userEvent.click(items()[1])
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
    expect(window.location.pathname).toBe('/clients/u2')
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
    const pane = () => within(screen.getAllByRole('navigation')[0]!)
    const footer = () => within(screen.getAllByRole('navigation')[1]!)
    const COUNTED = 'Komentarze, czeka: 2'
    beforeEach(() => {
      localStorage.setItem('kinora:pane', 'open')
      backend.queries['coachings:clients'] = [{ id: 'u2', name: 'Marek' }, { id: 'u3', name: 'Ewa' }]
      backend.queries['comments:freshCount'] = 2
      window.history.replaceState(null, '', '/clients/u2')
    })

    it('in the pane, under their name, among the usual items', async () => {
      render(<App online />)
      const parts = () => within(pane().getByRole('list', { name: 'Marek' }))
      const names = () => parts().getAllByRole('button').map((each) => each.getAttribute('aria-label') ?? each.textContent)
      expect(names()).toEqual([t('client.parts.about'), t('client.parts.plan'), COUNTED])
      expect(parts().getByRole('button', { name: t('client.parts.about') })).toHaveAttribute('aria-current', 'page')
      for (const name of ['Marek', 'Ewa', t('plans.title')]) expect(pane().getByRole('button', { name })).toBeInTheDocument()

      await userEvent.click(parts().getByRole('button', { name: COUNTED }))
      expect(window.location.pathname).toBe('/clients/u2/comments')
      expect(parts().getByRole('button', { name: COUNTED })).toHaveAttribute('aria-current', 'page')
      window.history.back()
      await waitFor(() => expect(window.location.pathname).toBe('/clients/u2'))
      expect(parts().getByRole('button', { name: t('client.parts.about') })).toHaveAttribute('aria-current', 'page')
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
      const plan = within(pane().getByRole('list', { name: 'Marek' })).getByRole('button', { name: t('client.parts.plan') })
      expect(plan).toHaveAttribute('title', t('client.parts.plan'))
      expect(plan).toHaveTextContent('')
      await userEvent.click(plan)
      expect(window.location.pathname).toBe('/clients/u2/plan')
    })

    it('alone in the footer of a phone, until going back to all clients', async () => {
      render(<App online />)
      const names = () => footer().getAllByRole('button').map((each) => each.getAttribute('aria-label') ?? each.textContent)
      expect(names()).toEqual([t('client.parts.about'), t('nav.plan'), COUNTED])
      await userEvent.click(footer().getByRole('button', { name: t('nav.plan') }))
      expect(window.location.pathname).toBe('/clients/u2/plan')
      // Not to About, where the browser's own button leads.
      await userEvent.click(inPage().getByRole('button', { name: t('client.back') }))
      expect(window.location.pathname).toBe('/')
      expect(names()).toContain(t('nav.clients'))
    })

    it('with a plus on the new comments past the limit of the counting', () => {
      for (const [count, shown] of [[50, '50'], [51, '50+']] as const) {
        backend.queries['comments:freshCount'] = count
        const { unmount } = render(<App online />)
        for (const nav of [pane(), footer()]) {
          expect(nav.getByRole('button', { name: `Komentarze, czeka: ${shown}` })).toHaveTextContent(shown)
        }
        unmount()
      }
    })

    it('also during a review, which is about the plan', () => {
      backend.queries['reviews:pending'] = null
      window.history.replaceState(null, '', '/clients/u2/review')
      render(<App online />)
      expect(footer().getByRole('button', { name: t('nav.plan') })).toHaveAttribute('aria-current', 'true')
      expect(footer().getByRole('button', { name: t('client.parts.about') })).not.toHaveAttribute('aria-current')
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
    expect(screen.getByRole('heading', { level: 1, name: t('report.yourEarlier') })).toBeInTheDocument()
    earlier.unmount()

    signedInAs('coach')
    backend.queries['reports:ofClient'] = { name: 'Marek', reports: [] }
    window.history.replaceState(null, '', '/clients/u2/report')
    render(<App online />)
    expect(screen.getByRole('heading', { level: 1, name: t('report.title') })).toBeInTheDocument()
    expect(screen.getByText('Marek')).toBeInTheDocument()
  })
})

describe('the remarks', () => {
  it('are opened from the client’s main screen, and are below the client for the coach', async () => {
    vi.stubGlobal('scrollTo', () => {})
    signedInAs('client')
    backend.queries['coachings:coach'] = { name: 'Jan' }
    backend.queries['comments:currentCount'] = { new: 1, current: 2 }
    backend.queries['comments:remarksOf'] = { name: 'Ola', firstName: 'Ola', current: 0, settled: 0 }
    window.history.replaceState(null, '', '/')
    const { unmount, rerender } = render(<App online />)
    // Whether they are new is only for the coach.
    const way = screen.getByRole('button', { name: new RegExp(`^${t('remarks.title')}.*${t('remarks.currentCount', { number: 2 })}`) })
    expect(way).toHaveClass('bg-card-a')
    backend.queries['comments:currentCount'] = { new: 1, current: 200 }
    rerender(<App online />)
    expect(way).toHaveTextContent(/200$/)
    backend.queries['comments:currentCount'] = { new: 1, current: 201 }
    rerender(<App online />)
    expect(way).toHaveTextContent(/200\+$/)
    await userEvent.click(way)
    expect(window.location.pathname).toBe('/remarks')
    expect(screen.getByRole('heading', { level: 1, name: t('remarks.title') })).toBeInTheDocument()
    unmount()

    signedInAs('coach')
    backend.queries['comments:remarksOf'] = { name: 'Marek', firstName: 'Marek', current: 0, settled: 0 }
    window.history.replaceState(null, '', '/clients/u2/remarks')
    render(<App online />)
    expect(screen.getByRole('heading', { level: 1, name: t('remarks.title') })).toBeInTheDocument()
    expect(screen.getByText('Marek')).toBeInTheDocument()
    vi.unstubAllGlobals()
  })
})

describe('the goals', () => {
  const GOALS = { id: 'u1', name: 'Ola', current: [{ id: 'g1', text: 'Bieg', addedOn: '2027-01-05', at: 0 }], hasReached: false }

  it('are on the client’s main screen, with a coach, without one and without trainings, and on their own page', async () => {
    for (const coach of [{ name: 'Jan' }, null]) {
      signedInAs('client')
      backend.queries['coachings:coach'] = coach
      backend.queries['goals:ofClient'] = GOALS
      window.history.replaceState(null, '', '/')
      const { unmount } = render(<App online />)
      expect(screen.getAllByText('Bieg')).toHaveLength(1)
      await userEvent.click(screen.getByRole('button', { name: t('goals.all') }))
      expect(window.location.pathname).toBe('/goals')
      expect(screen.getByRole('heading', { level: 1, name: t('goals.yours') })).toBeInTheDocument()
      unmount()
    }
  })

  it('are below the client for the coach, with About marked', () => {
    signedInAs('coach')
    backend.queries['coachings:clients'] = [{ id: 'u2', name: 'Marek' }]
    backend.queries['goals:ofClient'] = { ...GOALS, id: 'u2', name: 'Marek' }
    window.history.replaceState(null, '', '/clients/u2/goals')
    render(<App online />)
    expect(screen.getByRole('heading', { level: 1, name: t('goals.title') })).toBeInTheDocument()
    const marked = screen.getAllByRole('button', { name: t('client.parts.about') })
    expect(marked.some((each) => each.hasAttribute('aria-current'))).toBe(true)
  })
})

describe('the visits', () => {
  const VISIT = { date: '2026-12-01', kind: 'massage', done: 'Rozluźnione plecy' }

  it('have the last public one on the client’s main screen, with a coach and without one, and a page', async () => {
    for (const coach of [{ name: 'Jan' }, null]) {
      signedInAs('client')
      backend.queries['coachings:coach'] = coach
      backend.queries['visits:myLast'] = VISIT
      window.history.replaceState(null, '', '/')
      const { unmount } = render(<App online />)
      expect(screen.getByText(/Rozluźnione plecy/)).toBeInTheDocument()
      await userEvent.click(screen.getByRole('button', { name: t('visits.all') }))
      expect(window.location.pathname).toBe('/visits')
      expect(screen.getByRole('heading', { level: 1, name: t('visits.yours') })).toBeInTheDocument()
      unmount()
    }
  })

  it('leave no trace on the client’s main screen without a public one', () => {
    signedInAs('client')
    backend.queries['coachings:coach'] = { name: 'Jan' }
    backend.queries['visits:myLast'] = null
    render(<App online />)
    expect(screen.queryByText(t('visits.last'))).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: t('visits.all') })).not.toBeInTheDocument()
  })

  it('are below the client for the coach, with About marked', () => {
    signedInAs('coach')
    backend.queries['coachings:clients'] = [{ id: 'u2', name: 'Marek' }]
    backend.queries['visits:about'] = { id: 'u2', name: 'Marek', firstName: 'Marek' }
    window.history.replaceState(null, '', '/clients/u2/visits')
    render(<App online />)
    expect(screen.getByRole('heading', { level: 1, name: t('visits.title') })).toBeInTheDocument()
    const marked = screen.getAllByRole('button', { name: t('client.parts.about') })
    expect(marked.some((each) => each.hasAttribute('aria-current'))).toBe(true)
  })
})

describe('the body page', () => {
  const SETS = { name: 'Marek', hasCycle: false, time: 'week', bodyParts: [] }

  it('opens from the client’s main screen', async () => {
    signedInAs('client')
    backend.queries['coachings:coach'] = { name: 'Jan' }
    backend.queries['body:sets'] = SETS
    render(<App online />)
    await userEvent.click(screen.getByRole('button', { name: t('body.title') }))
    expect(window.location.pathname).toBe('/body')
    await userEvent.click(screen.getByRole('button', { name: t('points.views.points') }))
    expect(window.location.pathname).toBe('/body/points')
    expect(screen.getByRole('heading', { level: 1, name: t('body.title') })).toBeInTheDocument()
  })

  it('has the number of current points on the way in, for both, and nothing without any', () => {
    for (const role of ['client', 'coach'] as const) {
      signedInAs(role)
      backend.queries['coachings:coach'] = { name: 'Jan' }
      backend.queries['trainings:ofClient'] = { ...(backend.queries['trainings:ofClient'] as object), viewer: role }
      window.history.replaceState(null, '', role === 'coach' ? '/clients/u2' : '/')
      for (const [count, name] of [[3, 'Ciało 3 punkty'], [1, 'Ciało 1 punkt'], [0, 'Ciało']] as const) {
        backend.queries['bodyPoints:currentCount'] = count
        const { unmount } = render(<App online />)
        expect(screen.getByRole('button', { name: /^Ciało/ }).textContent).toBe(name.replace('Ciało ', 'Ciało'))
        unmount()
      }
    }
  })

  it('opens from the main screen also without a coach, after the weight, as the points stay the client’s', async () => {
    signedInAs('client')
    backend.queries['bodyPoints:currentCount'] = 3
    backend.queries['body:sets'] = SETS
    window.history.replaceState(null, '', '/')
    render(<App online />)
    const way = screen.getByRole('button', { name: /^Ciało/ })
    expect(way.textContent).toBe('Ciało3 punkty')
    expect(way.previousElementSibling).toHaveTextContent(t('measurements.title'))
    await userEvent.click(way)
    expect(window.location.pathname).toBe('/body')
    expect(screen.getByRole('heading', { level: 1, name: t('body.title') })).toBeInTheDocument()
  })

  it('opens from About for the coach, which stays marked', async () => {
    signedInAs('coach')
    backend.queries['coachings:clients'] = [{ id: 'u2', name: 'Marek' }]
    backend.queries['trainings:ofClient'] = { ...(backend.queries['trainings:ofClient'] as object), id: 'u2', viewer: 'coach' }
    backend.queries['body:sets'] = SETS
    window.history.replaceState(null, '', '/clients/u2')
    render(<App online />)
    await userEvent.click(screen.getByRole('button', { name: t('body.title') }))
    expect(window.location.pathname).toBe('/clients/u2/body')
    expect(screen.getByRole('heading', { level: 1, name: t('body.title') })).toBeInTheDocument()
    const marked = screen.getAllByRole('button', { name: t('client.parts.about') })
    expect(marked.some((each) => each.hasAttribute('aria-current'))).toBe(true)
  })
})

describe('weight and sizes', () => {
  it('open from the client’s main screen with the last weight on the way in, also without a coach', async () => {
    for (const coach of [{ name: 'Jan' }, null]) {
      signedInAs('client')
      backend.queries['coachings:coach'] = coach
      backend.queries['weights:last'] = 82.4
      window.history.replaceState(null, '', '/')
      const { unmount } = render(<App online />)
      const way = screen.getByRole('button', { name: /^Waga i wymiary/ })
      expect(way).toHaveTextContent(/82,4 kg$/)
      await userEvent.click(way)
      expect(window.location.pathname).toBe('/measurements')
      expect(screen.getByRole('heading', { level: 1, name: t('measurements.title') })).toBeInTheDocument()
      unmount()
    }
  })

  it('open from About for the coach, which stays marked, and have no fact without an entry', async () => {
    signedInAs('coach')
    backend.queries['coachings:clients'] = [{ id: 'u2', name: 'Marek' }]
    backend.queries['trainings:ofClient'] = { ...(backend.queries['trainings:ofClient'] as object), id: 'u2', viewer: 'coach' }
    backend.queries['weights:last'] = null
    backend.queries['weights:about'] = { id: 'u2', name: 'Marek Lis', firstName: 'Marek' }
    window.history.replaceState(null, '', '/clients/u2')
    render(<App online />)
    const way = screen.getByRole('button', { name: /^Waga i wymiary/ })
    expect(way.textContent).toBe('Waga i wymiary')
    await userEvent.click(way)
    expect(window.location.pathname).toBe('/clients/u2/measurements')
    expect(screen.getByRole('heading', { level: 1, name: t('measurements.title') })).toBeInTheDocument()
    expect(screen.getByText('Marek Lis')).toBeInTheDocument()
    const marked = screen.getAllByRole('button', { name: t('client.parts.about') })
    expect(marked.some((each) => each.hasAttribute('aria-current'))).toBe(true)
  })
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

  it.each(['/', '/plans', '/reviews', '/invite'])('is not there on the main screen %s, which has the logo', (path) => {
    signedInAs('coach')
    backend.queries['plans:mine'] = []
    backend.queries['reviews:queue'] = []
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

describe('Home in the coach’s pane', () => {
  it('is the first item, and leaves the mark to the clients on the main screen', async () => {
    signedInAs('coach')
    window.history.replaceState(null, '', '/settings')
    render(<App online />)
    const pane = within(screen.getAllByRole('navigation', { name: t('nav.title') })[0])
    const [, first] = pane.getAllByRole('button')
    expect(first).toHaveAccessibleName(t('nav.home'))
    await userEvent.click(first)
    expect(window.location.pathname).toBe('/')
    expect(first).not.toHaveAttribute('aria-current')
    expect(pane.getByRole('button', { name: t('home.clients') })).toHaveAttribute('aria-current', 'page')
  })
})
