import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ARMED_AFTER, ARMED_TO_READ } from '../lib/armed'
import { t } from '../test/t'
import { RemoveInSheet } from './RemoveInSheet'
import { SaveButtons } from './SaveButtons'
import { Sheet } from './Sheet'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const WARNING = 'Naciśnij ponownie, aby usunąć cel.'
const show = (onRemove = vi.fn(() => Promise.resolve())) => {
  render(
    <Sheet title="Cel" onClose={() => {}}>
      <p>Pola</p>
      <RemoveInSheet label="Usuń cel" warning={WARNING} onRemove={onRemove} />
    </Sheet>,
  )
  return onRemove
}
const button = () => screen.getByRole('button', { name: 'Usuń cel' })
const press = () => act(async () => fireEvent.click(button()))

it('is in the header, right before the cross', () => {
  show()
  const header = screen.getByRole('heading', { name: 'Cel' }).closest('header')!
  expect(within(header).getAllByRole('button')).toEqual([button(), screen.getByRole('button', { name: t('sheet.close') })])
})

it('removes only on a second press, and until then says what will be lost', async () => {
  const onRemove = show()
  expect(button()).not.toHaveTextContent('?')
  await press()
  expect(button()).toHaveTextContent('?')
  // In a place that was there before, or a screen reader wouldn't read it out.
  expect(screen.getByRole('status')).toHaveTextContent(WARNING)
  expect(onRemove).not.toHaveBeenCalled()
  act(() => vi.advanceTimersByTime(ARMED_AFTER))
  await press()
  expect(onRemove).toHaveBeenCalledOnce()
})

it('goes back to how it was without a second press', async () => {
  const onRemove = show()
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
  await press()
  act(() => vi.advanceTimersByTime(ARMED_TO_READ))
  expect(button()).not.toHaveTextContent('?')
  expect(screen.getByRole('status')).toBeEmptyDOMElement()
  await press()
  expect(onRemove).not.toHaveBeenCalled()
})

it('says when it failed, and can be pressed again', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  show(vi.fn(() => Promise.reject(new Error('offline'))))
  await press()
  act(() => vi.advanceTimersByTime(ARMED_AFTER))
  await press()
  expect(screen.getByRole('status')).toHaveTextContent(t('client.failed'))
  await press()
  expect(screen.getByRole('status')).toHaveTextContent(WARNING)
})

it('has no way out beside saving that would do the same as the cross, only a step back', async () => {
  const onBack = vi.fn()
  const { rerender } = render(<SaveButtons state="idle" />)
  expect(screen.getAllByRole('button')).toEqual([screen.getByRole('button', { name: t('client.save') })])
  rerender(<SaveButtons state="idle" onBack={onBack} />)
  fireEvent.click(screen.getByRole('button', { name: t('sheet.back') }))
  expect(onBack).toHaveBeenCalledOnce()
})
