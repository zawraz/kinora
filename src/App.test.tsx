import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { beforeEach, expect, it, vi } from 'vitest'
import App from './App'
import { setLanguage } from './i18n'
import { t } from './test/t'

// The backend as the screens see it: each test sets what it answers.
const backend = vi.hoisted(() => ({
  auth: { isLoading: false, isAuthenticated: false },
  queries: {} as Record<string, unknown>,
  chooseRole: vi.fn(),
  signIn: vi.fn(),
  signOut: vi.fn(),
  flowError: null as { error: string } | null,
}))
vi.mock('convex/react', () => ({
  useConvexAuth: () => backend.auth,
  useQuery: (query: FunctionReference<'query'>) => backend.queries[getFunctionName(query)],
  useMutation: () => backend.chooseRole,
}))
vi.mock('@convex-dev/auth/react', () => ({ useAuthActions: () => ({ signOut: backend.signOut }) }))
vi.mock('@convex-dev/auth/methods/google/react', () => ({
  useSignInWithGoogle: () => ({ signIn: backend.signIn }),
  useOauth: () => ({ flowError: backend.flowError }),
}))

const signedInAs = (role: 'coach' | 'client' | null, isAdmin = false) => {
  backend.auth = { isLoading: false, isAuthenticated: true }
  backend.queries = { 'users:me': { id: 'u1', name: 'Ola', role, isAdmin }, 'billing:current': role && { id: 'free' } }
}

beforeEach(() => {
  backend.auth = { isLoading: false, isAuthenticated: false }
  backend.queries = {}
  backend.flowError = null
  backend.chooseRole.mockReset().mockResolvedValue(null)
  backend.signIn.mockReset().mockResolvedValue({ status: 'redirect' })
  backend.signOut.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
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

it.each(['coach', 'client'] as const)('greets a %s, shows their plan and signs them out', async (role) => {
  signedInAs(role)
  render(<App online />)
  expect(screen.getByRole('heading')).toHaveTextContent('Cześć, Ola!')
  expect(screen.getByText(t(`home.${role}`))).toBeInTheDocument()
  expect(screen.getByText(t('billing.plans.free'))).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: t('home.signOut') }))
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
