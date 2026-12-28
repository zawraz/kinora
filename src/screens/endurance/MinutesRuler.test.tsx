import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MINUTES, SHORT_MINUTES, TOTAL_MINUTES } from '../../lib/enduranceScales'
import { MinutesRuler } from './MinutesRuler'

const onChange = vi.fn()
const onSubmit = vi.fn((event: Event) => event.preventDefault())
const show = (seconds: number | null, last?: number, scale = SHORT_MINUTES) =>
  render(
    <form onSubmit={(event) => onSubmit(event.nativeEvent)}>
      <MinutesRuler name="time" label="Czas" scale={scale} seconds={seconds} last={last} rest={120} onChange={onChange} />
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

describe('for a result', () => {
  it('moves by 5 seconds, always to a whole number of them, all day long', () => {
    show(1, undefined, TOTAL_MINUTES)
    for (const start of [15, 30 * 60, 60 * 60 + 2, 7 * 60 * 60 + 23, TOTAL_MINUTES.max * 60 - 200]) {
      fireEvent.change(field(), { target: { value: `${Math.floor(start / 60)}:${String(start % 60).padStart(2, '0')}` } })
      // What is typed is never changed by it.
      expect(onChange).toHaveBeenLastCalledWith(start)
      let before = start
      for (let i = 0; i < 30; i++) {
        press('ArrowRight')
        const now = onChange.mock.lastCall![0]
        expect(now % 5).toBe(0)
        expect(now - before).toBeGreaterThan(0)
        if (i > 0) expect(now - before).toBe(5)
        before = now
      }
      fireEvent.pointerDown(slider(), { clientX: 500 })
      for (let x = 499; x > 440; x -= 7) {
        fireEvent.pointerMove(slider(), { clientX: x })
        expect(onChange.mock.lastCall![0] % 5).toBe(0)
      }
      fireEvent.pointerUp(slider())
    }
  })

  it('moves by 5 minutes with Page Up and Page Down', () => {
    show(1800, undefined, TOTAL_MINUTES)
    press('PageUp')
    expect(onChange).toHaveBeenLastCalledWith(2100)
    press('PageDown')
    press('PageDown')
    expect(onChange).toHaveBeenLastCalledWith(1500)
  })

  it('stops at a whole number of them also at the ends', () => {
    show(12, undefined, { ...TOTAL_MINUTES, min: 0.02 })
    for (let i = 0; i < 5; i++) press('ArrowLeft')
    expect(onChange).toHaveBeenLastCalledWith(5)
    // Less can still be typed.
    fireEvent.change(field(), { target: { value: '0:01' } })
    expect(onChange).toHaveBeenLastCalledWith(1)
  })

  it('has evenly spaced marks, labelled in minutes and seconds, with typed seconds between them', () => {
    show(2554, undefined, TOTAL_MINUTES)
    expect(field()).toHaveValue('42:34')
    const marks = [...slider().querySelectorAll<HTMLElement>('[data-mark]')]
    const places = marks.map(({ style }) => parseFloat(style.transform.replace('translateX(', '')))
    for (const [index, place] of places.entries()) if (index > 0) expect(place - places[index - 1]!).toBeCloseTo(12, 6)
    const labels = marks.map(({ textContent }) => textContent).filter(Boolean)
    expect(labels).toContain('42:30')
    expect(labels).toContain('43:00')
    // 42:34 is a fifth of a step before the mark at 42:35.
    const strip = slider().querySelector<HTMLElement>('[data-strip]')!
    const at = -parseFloat(strip.style.transform.replace('translateX(', ''))
    expect(at).toBeCloseTo((2554 / 5) * 12, 6)
  })

  it('leaves what the coach plans in whole minutes', () => {
    show(1200, undefined, MINUTES)
    press('ArrowRight')
    expect(onChange).toHaveBeenLastCalledWith(1260)
    expect([...slider().querySelectorAll('[data-mark]')].map(({ textContent }) => textContent)).toContain('25')
  })
})
