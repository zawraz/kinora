import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { ConvexError } from 'convex/values'
import { beforeEach, expect, it, vi } from 'vitest'
import { t } from '../../test/t'
import { OwnTestForm } from './OwnTestForm'

const mutate = vi.hoisted(() => vi.fn())
vi.mock('convex/react', async (original) => ({
  ...(await original<object>()),
  useMutation: (mutation: FunctionReference<'mutation'>) => (args: unknown) => mutate(getFunctionName(mutation), args),
}))

const HOME = '/clients/u2/tests'
const onSaved = vi.fn()
const tick = (name: string) => userEvent.click(screen.getByRole('button', { name }))
const isTicked = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed') === 'true'
const better = () => screen.getByLabelText<HTMLSelectElement>(t('tests.betterWhen'))
const choices = () => within(better()).getAllByRole('option').map(({ textContent }) => textContent)
const save = () => userEvent.click(screen.getByRole('button', { name: t('tests.saveOwn') }))
const fillIn = async () => {
  await userEvent.type(screen.getByLabelText(t('tests.name')), 'Spacer farmera')
  await userEvent.type(screen.getByLabelText(t('tests.how')), 'Dwa odważniki.')
}

beforeEach(() => {
  window.history.replaceState(null, '', `${HOME}/new`)
  mutate.mockReset().mockResolvedValue('o1')
  onSaved.mockReset()
  vi.spyOn(console, 'error').mockImplementation(() => {})
  render(<OwnTestForm home={HOME} onSaved={onSaved} />)
})

it('saves a test with what is ticked, its units and when it got better, and goes back', async () => {
  await fillIn()
  await tick('Czas')
  await tick('Dystans')
  await userEvent.selectOptions(screen.getByLabelText('Czas, jednostka'), 'min')
  await userEvent.selectOptions(better(), 'Czas jest krótszy')
  await save()
  expect(mutate).toHaveBeenCalledExactlyOnceWith('ownTests:create', {
    fields: {
      name: 'Spacer farmera',
      how: 'Dwa odważniki.',
      measures: [
        { what: 'distance', unit: 'm' },
        { what: 'time', unit: 'min' },
      ],
      decides: { what: 'time', isLessBetter: true },
    },
  })
  expect(onSaved).toHaveBeenCalledExactlyOnceWith('o1')
  expect(window.location.pathname).toBe(HOME)
})

it('offers only what is ticked, and goes back to the first choice when the chosen one is gone', async () => {
  expect(better()).toBeDisabled()
  await tick('Czas')
  await tick('Średnie tętno, bpm')
  expect(choices()).toEqual(['Czas jest dłuższy', 'Czas jest krótszy', 'Średnie tętno jest wyższe', 'Średnie tętno jest niższe'])
  await userEvent.selectOptions(better(), 'Średnie tętno jest niższe')
  // Another one leaves the choice alone.
  await tick('Dystans')
  expect(better()).toHaveDisplayValue('Średnie tętno jest niższe')
  await tick('Średnie tętno, bpm')
  expect(isTicked('Średnie tętno, bpm')).toBe(false)
  expect(better()).toHaveDisplayValue('Dystans jest dłuższy')
})

it('says what is missing, and why it can’t be saved', async () => {
  await fillIn()
  await save()
  expect(screen.getByText(t('tests.nothingTicked'))).toBeInTheDocument()
  await tick('Powtórzenia')
  expect(screen.queryByText(t('tests.nothingTicked'))).not.toBeInTheDocument()
  fireEvent.change(screen.getByLabelText(t('tests.how')), { target: { value: '   ' } })
  await save()
  expect(screen.getByText(t('tests.howMissing'))).toBeInTheDocument()
  expect(mutate).not.toHaveBeenCalled()
  fireEvent.change(screen.getByLabelText(t('tests.how')), { target: { value: 'Drążek.' } })
  mutate.mockRejectedValueOnce(new ConvexError({ code: 'TOO_MANY_TESTS' }))
  await save()
  expect(screen.getByText(t('tests.tooManyOwn', { max: 50 }))).toBeInTheDocument()
  expect(onSaved).not.toHaveBeenCalled()
})

it('is made once, however fast it is pressed', async () => {
  await fillIn()
  await tick('Powtórzenia')
  const form = better().closest('form')!
  fireEvent.submit(form)
  fireEvent.submit(form)
  expect(mutate).toHaveBeenCalledOnce()
})
