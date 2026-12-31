import { act, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { useState, type ReactNode } from 'react'
import { beforeEach, expect, it, vi } from 'vitest'
import type { PlanView } from '../lib/plan'
import type { Training } from '../lib/progress'
import { waitUntilArmed } from '../test/armed'
import { t } from '../test/t'
import { NewTrainingSheet, TrainingSheet } from './client/TrainingSheet'
import { NameSheet } from './NameSheet'

const backend = vi.hoisted(() => ({ mutate: vi.fn() }))
vi.mock('convex/react', () => ({
  useQuery: () => null,
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => backend.mutate(getFunctionName(mutation), args),
}))
beforeEach(() => void backend.mutate.mockReset())

/** Opens and closes a form, like the screens that have one. */
function Opener({ children }: { children: (close: () => void) => ReactNode }) {
  const [isOpen, setIsOpen] = useState(false)
  return isOpen ? children(() => setIsOpen(false)) : <button onClick={() => setIsOpen(true)}>Open</button>
}
const press = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const PLAN = { of: { clientId: 'u2' }, shown: '1' } as unknown as PlanView
const TRAINING = { id: 't1', name: 'Trening A' } as Training

it('starts in the text box, and once saved passes on the answer and closes', async () => {
  const onSaved = vi.fn()
  render(<Opener>{(close) => <NameSheet title="Plan" label="Nazwa" onSave={async (name) => `${name}!`} onSaved={onSaved} onClose={close} />}</Opener>)
  await press('Open')
  expect(screen.getByLabelText('Nazwa')).toHaveFocus()
  await userEvent.type(screen.getByLabelText('Nazwa'), 'A{Enter}')
  expect(onSaved).toHaveBeenCalledExactlyOnceWith('A!')
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
})

it('closed before the answer, it neither passes it on nor closes the one opened since', async () => {
  const { promise, resolve } = Promise.withResolvers<string>()
  const onSaved = vi.fn()
  render(<Opener>{(close) => <NameSheet title="Plan" label="Nazwa" onSave={() => promise} onSaved={onSaved} onClose={close} />}</Opener>)
  await press('Open')
  await userEvent.type(screen.getByLabelText('Nazwa'), 'A{Enter}')
  await press(t('sheet.close'))
  await press('Open')
  await userEvent.type(screen.getByLabelText('Nazwa'), 'B')
  await act(async () => resolve('p1'))
  expect(onSaved).not.toHaveBeenCalled()
  expect(screen.getByLabelText('Nazwa')).toHaveValue('B')
})

it('takes no typing while it is saving, which would be lost, and keeps the focus', async () => {
  const { promise, reject } = Promise.withResolvers<string>()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  render(<NameSheet title="Plan" label="Nazwa" onSave={() => promise} onClose={() => {}} />)
  const field = screen.getByLabelText('Nazwa')
  await userEvent.type(field, 'A{Enter}B')
  expect(field).toHaveValue('A')
  expect(field).toHaveFocus()
  await act(async () => reject(new Error('offline')))
  await userEvent.type(field, 'C')
  expect(field).toHaveValue('AC')
})

it('is the same for a training, saved, added or removed', async () => {
  const remove = t('client.removeTraining')
  for (const [training, name, presses] of [
    [TRAINING, 'trainings:rename', [t('client.save')]],
    [undefined, 'trainings:create', [t('client.save')]],
    [TRAINING, 'trainings:remove', [remove, remove]],
  ] as const) {
    const { promise, resolve } = Promise.withResolvers<null>()
    backend.mutate.mockReturnValueOnce(promise)
    const { unmount } = render(<Opener>{(close) =>
          training ? <TrainingSheet training={training} onClose={close} /> : <NewTrainingSheet plan={PLAN} onClose={close} />
        }</Opener>)
    const field = () => screen.getByLabelText(t('client.trainingName'))
    await press('Open')
    await userEvent.type(field(), 'X')
    for (const each of presses) {
      waitUntilArmed()
      await press(each)
    }
    expect(backend.mutate.mock.lastCall![0]).toBe(name)
    await press(t('sheet.close'))
    await press('Open')
    await userEvent.type(field(), 'Y')
    await act(async () => resolve(null))
    expect(field()).toHaveValue(`${training?.name ?? ''}Y`)
    unmount()
  }
})
