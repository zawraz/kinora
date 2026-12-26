import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { getFunctionName, type FunctionReference } from 'convex/server'
import { ConvexError } from 'convex/values'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { t } from '../../test/t'
import { ChangeOwnTest, OwnTestForm } from './OwnTestForm'

const { mutate, backend } = vi.hoisted(() => ({ mutate: vi.fn(), backend: { own: undefined as unknown } }))
vi.mock('convex/react', async (original) => ({
  ...(await original<object>()),
  useQuery: () => backend.own,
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
})

describe('a new test', () => {
  beforeEach(() => {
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
})

describe('changing one', () => {
  const PULL = { id: 'o1', name: 'Podciąganie', how: 'Drążek.', measures: [{ what: 'reps' }], decides: { what: 'reps', isLessBetter: false } }
  const { id: _, ...seen } = PULL
  const onRemoved = vi.fn()
  const form = () => <ChangeOwnTest home={HOME} id="o1" onSaved={onSaved} onRemoved={onRemoved} />
  const how = () => screen.getByLabelText(t('tests.how'))
  beforeEach(() => {
    backend.own = [PULL]
    onRemoved.mockReset()
  })

  it('starts filled in, and says when it changes elsewhere', async () => {
    const { rerender } = render(form())
    expect(screen.getByRole('heading', { level: 1, name: t('tests.newTitle') })).toBeInTheDocument()
    expect(screen.getByLabelText(t('tests.name'))).toHaveValue('Podciąganie')
    fireEvent.change(how(), { target: { value: 'Nachwyt.' } })
    backend.own = [{ ...PULL, name: 'Drążek' }]
    act(() => rerender(form()))
    expect(screen.getByText(t('tests.changedMeanwhile'))).toBeInTheDocument()
    expect(screen.getByLabelText(t('tests.name'))).toHaveValue('Drążek')
    mutate.mockRejectedValueOnce(new ConvexError({ code: 'TEST_CHANGED' }))
    await save()
    const fields = { ...seen, name: 'Drążek', how: 'Nachwyt.' }
    expect(mutate).toHaveBeenLastCalledWith('ownTests:update', { id: 'o1', fields, seen })
    expect(screen.getByText(t('tests.justChanged'))).toBeInTheDocument()
    await save()
    expect(mutate).toHaveBeenLastCalledWith('ownTests:update', { id: 'o1', fields, seen: { ...seen, name: 'Drążek' } })
    expect(onSaved).toHaveBeenCalledExactlyOnceWith('o1')
    expect(window.location.pathname).toBe(HOME)
  })

  it('deletes it in two steps', async () => {
    render(form())
    const remove = () => userEvent.click(screen.getByRole('button', { name: t('tests.removeOwn') }))
    expect(screen.queryByText(t('tests.removeOwnWarning'))).not.toBeInTheDocument()
    await remove()
    expect(mutate).not.toHaveBeenCalled()
    expect(screen.getByText(t('tests.removeOwnWarning'))).toBeInTheDocument()
    await remove()
    expect(mutate).toHaveBeenCalledExactlyOnceWith('ownTests:remove', { id: 'o1' })
    expect(onRemoved).toHaveBeenCalledOnce()
    expect(window.location.pathname).toBe(HOME)
  })

  it('says when it is gone, before and while it is open', () => {
    const { rerender, unmount } = render(form())
    fireEvent.change(how(), { target: { value: 'Nachwyt.' } })
    backend.own = []
    act(() => rerender(form()))
    expect(screen.getByText(t('tests.gone'))).toBeInTheDocument()
    expect(how()).toHaveValue('Nachwyt.')
    unmount()
    render(form())
    expect(screen.getByText(t('tests.gone'))).toBeInTheDocument()
    expect(screen.queryByLabelText(t('tests.how'))).not.toBeInTheDocument()
  })
})
