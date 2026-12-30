import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { Id } from '../../convex/_generated/dataModel'
import App from '../App'
import { setLanguage } from '../i18n'
import { ARMED_AFTER, ARMED_TO_READ } from '../lib/armed'
import { authorName } from '../lib/names'
import { goTo } from '../lib/path'
import { dismissedNews, dismissNews } from '../lib/dismissedNews'
import { draftsBy, hasUnsaved } from '../lib/unsaved'
import { chooseVideo, discardUploads } from '../lib/uploads'
import { t } from '../test/t'
import { fileOf } from '../test/video'

const backend = vi.hoisted(() => ({
  isAuthenticated: true,
  queries: {} as Record<string, unknown>,
  mutate: vi.fn(),
  signOut: vi.fn(),
}))
vi.mock('convex/react', () => ({
  useConvexAuth: () => ({ isLoading: false, isAuthenticated: backend.isAuthenticated }),
  useQuery: (query: FunctionReference<'query'>, args: unknown) => (args === 'skip' ? undefined : backend.queries[getFunctionName(query)]),
  usePaginatedQuery: () => ({ results: [], status: 'Exhausted', loadMore: () => {} }),
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))
vi.mock('@convex-dev/auth/react', () => ({ useAuthActions: () => ({ signOut: backend.signOut }) }))
vi.mock('@convex-dev/auth/methods/google/react', () => ({
  useSignInWithGoogle: () => ({ signIn: vi.fn() }),
  useOauth: () => ({ flowError: null }),
}))

const drafts = draftsBy<string, string>(Boolean)
let app: ReturnType<typeof render>
const show = (role: 'coach' | 'client' | null, clients = 0) => {
  backend.isAuthenticated = true
  backend.queries = {
    'users:me': { id: 'u1', name: 'Ola Nowak', firstName: 'Ola', picture: null, role, isAdmin: false },
    'coachings:clients': Array.from({ length: clients }, (_, index) => ({ id: `c${index}`, name: 'Marek' })),
  }
  app = render(<App online />)
}
/** What every device of theirs gets as soon as the account is deleted, before the session's end. */
const becomeNobody = () => {
  backend.queries = { 'users:me': null }
  app.rerender(<App online />)
}
const button = (name: string) => screen.getByRole('button', { name })
const press = (name: string) => act(async () => fireEvent.click(button(name)))
const open = () => press(t('account.delete'))
const sheet = () => within(screen.getByRole('dialog'))
const isGoneSaid = () => screen.queryByText(t('account.deleted')) !== null
/** Both presses, in the open sheet. */
const confirm = async () => {
  await act(async () => fireEvent.click(sheet().getByRole('button', { name: t('account.delete') })))
  act(() => vi.advanceTimersByTime(ARMED_AFTER))
  await press(t('home.deleteArmed'))
}

beforeEach(() => {
  vi.useFakeTimers()
  backend.mutate.mockReset().mockResolvedValue(null)
  backend.signOut.mockReset().mockImplementation(async () => {
    backend.isAuthenticated = false
    app.rerender(<App online />)
  })
  vi.spyOn(console, 'error').mockImplementation(() => {})
  vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  window.history.replaceState(null, '', '/settings')
})
afterEach(() => {
  // The message goes with the next screen.
  act(() => goTo('/elsewhere'))
  localStorage.clear()
  drafts.delete('x')
  vi.useRealTimers()
})

it.each([
  ['coach', 'account.coach'],
  ['client', 'account.client'],
  // Who hasn't chosen can delete it too.
  [null, 'account.client'],
] as const)('says what goes (%s), and that it can’t be undone', async (role, text) => {
  show(role)
  await open()
  expect(sheet().getByRole('heading', { name: t('account.delete') })).toBeInTheDocument()
  expect(sheet().getByText(t(text))).toBeInTheDocument()
  expect(sheet().getByText(t('account.forever'))).toBeInTheDocument()
  // Without clients there is nothing to say about them.
  expect(sheet().queryByText(/histori/)).not.toBeInTheDocument()
})

it('tells a coach how many clients lose them, in both languages', async () => {
  for (const [count, pl, en] of [
    [1, 'Twój klient zachowa konto i historię, ale straci trenera.', 'Your client keeps their account and history, but loses you as their coach.'],
    [3, 'Twoi klienci (3) zachowają konta i historię, ale stracą trenera.', 'Your 3 clients keep their accounts and history, but lose you as their coach.'],
    [12, 'Twoi klienci (12) zachowają konta i historię, ale stracą trenera.', 'Your 12 clients keep their accounts and history, but lose you as their coach.'],
  ] as const) {
    show('coach', count)
    await open()
    expect(sheet().getByText(pl)).toBeInTheDocument()
    act(() => setLanguage('en'))
    expect(sheet().getByText(en)).toBeInTheDocument()
    act(() => setLanguage('pl'))
    app.unmount()
  }
})

it('is not there for someone signed out', () => {
  backend.queries = {}
  backend.isAuthenticated = false
  app = render(<App online />)
  expect(screen.queryByText(t('account.title'))).not.toBeInTheDocument()
  expect(window.location.pathname).toBe('/settings')
})

it('deletes nothing on one press, on two quick ones, or once the time is over', async () => {
  show('client')
  await open()
  const own = sheet().getByRole('button', { name: t('account.delete') })
  const wasSaid = sheet().getByText(t('account.forever'))
  await act(async () => fireEvent.click(own))
  // Only the button says something else, and a screen reader reads that out.
  expect(own).toHaveAccessibleName(t('home.deleteArmed'))
  expect(wasSaid).toBeInTheDocument()
  expect(own.previousElementSibling).toHaveAttribute('aria-live', 'polite')
  expect(own.previousElementSibling).toHaveClass('sr-only')
  expect(own.previousElementSibling).toHaveTextContent(t('home.deleteArmed'))
  expect(fireEvent.keyDown(own, { key: 'Enter', repeat: true })).toBe(false)
  await act(async () => fireEvent.click(own))
  act(() => vi.advanceTimersByTime(ARMED_TO_READ))
  expect(own).toHaveAccessibleName(t('account.delete'))
  await press(t('client.cancel'))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(backend.mutate).not.toHaveBeenCalled()
})

it.each([false, true])('signs them out, says once that it is deleted, and forgets what was theirs (known first: %s)', async (isFirst) => {
  show('client')
  localStorage.setItem('kinora.timer.u1.t1', 'x')
  localStorage.setItem('kinora.timer.u2.t1', 'x')
  dismissNews('review', 'r1')
  drafts.set('x', 'Boli')
  act(() => chooseVideo({ exerciseId: 'e1' as Id<'exercises'>, clientId: 'u1' as Id<'users'>, name: 'RDL', file: fileOf(17) }))
  // The queries may tell before the mutation does.
  if (isFirst) backend.mutate.mockImplementation(async () => becomeNobody())
  await open()
  await confirm()
  expect(backend.mutate).toHaveBeenCalledExactlyOnceWith('accounts:remove', {})
  expect(backend.signOut).toHaveBeenCalledOnce()
  expect(window.location.pathname).toBe('/')
  expect(button(t('signIn.google'))).toBeInTheDocument()
  expect(screen.getByRole('alert')).toHaveTextContent(t('account.deleted'))
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(Object.keys(localStorage).filter((key) => key.startsWith('kinora.'))).toEqual(['kinora.timer.u2.t1'])
  expect(dismissedNews('review')).toBeNull()
  expect(hasUnsaved()).toBe(false)

  act(() => goTo('/settings'))
  act(() => goTo('/'))
  expect(button(t('signIn.google'))).toBeInTheDocument()
  expect(isGoneSaid()).toBe(false)
})

it('says so when it fails, and leaves them signed in to try again', async () => {
  show('client')
  localStorage.setItem('kinora.timer.u1.t1', 'x')
  backend.mutate.mockRejectedValueOnce(new Error('offline'))
  await open()
  await confirm()
  expect(sheet().getByRole('alert')).toHaveTextContent(t('client.failed'))
  expect(backend.signOut).not.toHaveBeenCalled()
  expect(localStorage.getItem('kinora.timer.u1.t1')).toBe('x')
  await confirm()
  expect(isGoneSaid()).toBe(true)
})

it('tells of a failure also when the sheet was closed meanwhile', async () => {
  show('client')
  const { promise, reject } = Promise.withResolvers<null>()
  backend.mutate.mockReturnValueOnce(promise)
  await open()
  await confirm()
  expect(button(t('client.cancel'))).toBeDisabled()
  expect(sheet().getByRole('button', { name: t('account.delete') })).toBeDisabled()
  await press(t('sheet.close'))
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  await act(async () => reject(new Error('offline')))
  expect(screen.getByRole('alert')).toHaveTextContent(t('client.failed'))
  await open()
  expect(screen.queryByRole('alert')).not.toBeInTheDocument()
})

it('can’t be pressed by a coach before the number of clients is there', async () => {
  show('coach', 3)
  const { 'coachings:clients': clients } = backend.queries
  delete backend.queries['coachings:clients']
  app.rerender(<App online />)
  expect(button(t('account.delete'))).toBeDisabled()
  await open()
  backend.queries['coachings:clients'] = clients
  app.rerender(<App online />)
  // Nothing opens by itself.
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  expect(button(t('account.delete'))).toBeEnabled()
  await open()
  expect(sheet().getByText(t('account.clients', { count: 3 }))).toBeInTheDocument()
  app.unmount()
  // A client has none to wait for.
  show('client')
  delete backend.queries['coachings:clients']
  app.rerender(<App online />)
  expect(button(t('account.delete'))).toBeEnabled()
})

/** What is on a device of the client who is signed in there. */
const leaveThings = () => {
  localStorage.setItem('kinora.timer.u1.t1', 'x')
  localStorage.setItem('kinora.timer.u2.t1', 'x')
  dismissNews('review', 'r1')
  drafts.set('x', 'Boli')
  act(() => chooseVideo({ exerciseId: 'e1' as Id<'exercises'>, clientId: 'u1' as Id<'users'>, name: 'RDL', file: fileOf(17) }))
}
const thingsLeft = () => [localStorage.getItem('kinora.timer.u1.t1'), dismissedNews('review'), drafts.get('x'), hasUnsaved()]

it.each(['/', '/settings', '/join/abc123'])('is forgotten on another device too, wherever it is (%s)', (path) => {
  window.history.replaceState(null, '', path)
  show('client')
  leaveThings()
  backend.queries = { 'users:me': null, 'accounts:deletedHere': 'u1' }
  app.rerender(<App online />)
  expect(thingsLeft()).toEqual([null, null, undefined, false])
  expect(localStorage.getItem('kinora.timer.u2.t1')).toBe('x')
  // Its session ends by itself, and the message is for the device it was deleted on.
  expect(backend.signOut).not.toHaveBeenCalled()
  expect(isGoneSaid()).toBe(false)
})

it('loses nothing when the sign-in is only away for a moment', () => {
  window.history.replaceState(null, '', '/')
  show('client')
  leaveThings()
  const before = thingsLeft()
  const { queries } = backend
  for (const deletedHere of [undefined, null]) {
    backend.queries = { 'users:me': null, 'accounts:deletedHere': deletedHere }
    app.rerender(<App online />)
    backend.isAuthenticated = false
    app.rerender(<App online />)
    backend.isAuthenticated = true
    backend.queries = queries
    app.rerender(<App online />)
    expect(thingsLeft()).toEqual(before)
  }
  act(() => discardUploads())
})

it('ends on the sign-in screen on another device, without the message', () => {
  show('coach')
  act(() => becomeNobody())
  expect(window.location.pathname).toBe('/')
  expect(button(t('signIn.google'))).toBeInTheDocument()
  expect(isGoneSaid()).toBe(false)
})

it('calls a coach who is gone so, and anyone else without a name as before', () => {
  expect(authorName(t, 'Ola', undefined)).toBe('Ola')
  expect(authorName(t, null, true)).toBe('Były trener')
  expect(authorName(t, null, undefined)).toBe(t('home.noName'))
})
