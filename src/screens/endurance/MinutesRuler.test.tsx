import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, expect, it, vi } from 'vitest'
import { SHORT_MINUTES } from '../../lib/enduranceScales'
import { MinutesRuler } from './MinutesRuler'

const onChange = vi.fn()
const onSubmit = vi.fn((event: Event) => event.preventDefault())
const show = (seconds: number | null, last?: number) =>
  render(
    <form onSubmit={(event) => onSubmit(event.nativeEvent)}>
      <MinutesRuler name="time" label="Czas" scale={SHORT_MINUTES} seconds={seconds} last={last} rest={120} onChange={onChange} />
      <button>Zapisz</button>
    </form>,
  )
const field = () => screen.getByLabelText<HTMLInputElement>('Czas')
const slider = () => screen.getByRole('slider')
const press = (key: string) => fireEvent.keyDown(slider(), { key })

beforeEach(() => vi.clearAllMocks())

it('shows seconds only when there are some, and tells whole seconds', () => {
  const { unmount } = show(454)
  expect(field()).toHaveValue('7:34')
  expect(onChange).toHaveBeenLastCalledWith(454)
  unmount()
  show(420)
  expect(field()).toHaveValue('7')
  for (const [text, seconds] of [['7:05', 425], ['0:45', 45], ['12', 720], ['9:59', 599]] as const) {
    fireEvent.change(field(), { target: { value: text } })
    expect(onChange).toHaveBeenLastCalledWith(seconds)
    expect(field()).toBeValid()
  }
})

it('turns a dot and a comma into a colon at once, and leaves the cursor where it was', async () => {
  show(null)
  await userEvent.type(field(), '7.34')
  expect(field()).toHaveValue('7:34')
  expect(onChange).toHaveBeenLastCalledWith(454)
  await userEvent.clear(field())
  await userEvent.type(field(), '1234')
  await userEvent.type(field(), ',', { initialSelectionStart: 1, initialSelectionEnd: 1 })
  expect(field()).toHaveValue('1:234')
  expect(field().selectionStart).toBe(2)
})

it.each(['7:5', '7:75', '7:', ':30', 'siedem', '7:34:1', ' '])('stops saving at "%s", and says how to type it', async (text) => {
  show(120)
  fireEvent.change(field(), { target: { value: text } })
  expect(onChange).toHaveBeenLastCalledWith(null)
  expect(field().validationMessage).toBe('Wpisz tak: 7:34')
  await userEvent.click(screen.getByRole('button', { name: 'Zapisz' }))
  expect(onSubmit).not.toHaveBeenCalled()
  fireEvent.change(field(), { target: { value: '7:34' } })
  await userEvent.click(screen.getByRole('button', { name: 'Zapisz' }))
  expect(onSubmit).toHaveBeenCalledOnce()
})

it('stops saving at what is out of reach, and says what isn’t', () => {
  show(120)
  for (const text of ['0:14', '60:01']) {
    fireEvent.change(field(), { target: { value: text } })
    expect(onChange).toHaveBeenLastCalledWith(null)
    expect(field().validationMessage).toBe('Wpisz od 0:15 do 60')
  }
  fireEvent.change(field(), { target: { value: '' } })
  expect(field().validity.valueMissing).toBe(true)
  expect(field().validity.customError).toBe(false)
})

it('moves on from the minutes and seconds, and says them in words', () => {
  show(454, 61)
  expect(slider()).toHaveAttribute('aria-valuetext', '7 minut 34 sekundy, ostatnio: 1 minuta 1 sekunda')
  press('ArrowRight')
  expect(field()).toHaveValue('8')
  press('ArrowRight')
  expect(field()).toHaveValue('8:30')
  expect(slider()).toHaveAttribute('aria-valuetext', '8 minut 30 sekund, ostatnio: 1 minuta 1 sekunda')
  expect(onChange).toHaveBeenLastCalledWith(510)
  press('PageDown')
  expect(field()).toHaveValue('7:30')
  // While the seconds are being typed the ruler stays at the minutes.
  fireEvent.change(field(), { target: { value: '9:3' } })
  expect(slider()).toHaveAttribute('aria-valuenow', '9')
})
