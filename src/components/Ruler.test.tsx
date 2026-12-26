import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Moon } from 'lucide-react'
import { expect, it, vi } from 'vitest'
import { Ruler } from './Ruler'

const SCALE = { step: 0.5, gap: 24, labelEvery: 1, longEvery: 1, min: 0, max: 16 }
const show = (start?: number) => {
  const onChange = vi.fn()
  render(<Ruler name="sleep" label="Sen" icon={Moon} unit="h" rulerLabel="Miarka" scale={SCALE} start={start} rest={7} onChange={onChange} />)
  return onChange
}

it('starts empty without a number, until it is moved', async () => {
  const onChange = show()
  expect(screen.getByLabelText('Sen')).toHaveValue(null)
  expect(screen.getByRole('slider')).toHaveAttribute('aria-valuetext', '–')
  expect(onChange).toHaveBeenLastCalledWith(null)
  screen.getByRole('slider').focus()
  await userEvent.keyboard('{ArrowRight}')
  expect(screen.getByLabelText('Sen')).toHaveValue(7.5)
  expect(onChange).toHaveBeenLastCalledWith(7.5)
})

it('tells its first number, and none when it is out of reach or gone', () => {
  const onChange = show(6.5)
  expect(onChange).toHaveBeenLastCalledWith(6.5)
  const change = (value: string) => fireEvent.change(screen.getByLabelText('Sen'), { target: { value } })
  change('20')
  expect(onChange).toHaveBeenLastCalledWith(null)
  change('8')
  expect(onChange).toHaveBeenLastCalledWith(8)
  change('')
  expect(onChange).toHaveBeenLastCalledWith(null)
})

it('takes nothing finer than its precision, when it has one', () => {
  const scale = { step: 0.1, gap: 14, labelEvery: 1, longEvery: 1, min: 20, max: 500 }
  render(<Ruler name="weight" label="Waga" unit="kg" rulerLabel="Miarka" scale={scale} precision={0.1} start={82.4} rest={70} />)
  const field = screen.getByLabelText<HTMLInputElement>('Waga')
  expect(field).toBeValid()
  fireEvent.change(field, { target: { value: '82.45' } })
  expect(field).toBeInvalid()
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowLeft']) fireEvent.keyDown(screen.getByRole('slider'), { key })
  expect(field).toHaveValue(82.5)
  expect(field).toBeValid()
})

it('takes a new number in the next round without beginning again, so the focus stays', () => {
  const onChange = vi.fn()
  const onTouch = vi.fn()
  const ruler = (start: number | undefined, round?: number) => (
    <Ruler name="sleep" label="Sen" unit="h" rulerLabel="Miarka" scale={SCALE} start={start} rest={start ?? 7} round={round} onChange={onChange} onTouch={onTouch} />
  )
  const { rerender } = render(ruler(6.5, 0))
  const field = screen.getByLabelText('Sen')
  for (const element of [field, screen.getByRole('slider')]) {
    element.focus()
    rerender(ruler(8, 1))
    expect(field).toHaveValue(8)
    expect(onChange).toHaveBeenLastCalledWith(8)
    expect(element).toHaveFocus()
    rerender(ruler(undefined, 2))
    expect(field).toHaveValue(null)
    expect(element).toHaveFocus()
    rerender(ruler(6.5, 0))
  }
  expect(onTouch).not.toHaveBeenCalled()
  // In the same round it is what the person sets.
  fireEvent.change(field, { target: { value: '9' } })
  rerender(ruler(5, 0))
  expect(field).toHaveValue(9)
})

it('goes on from the new number when the round changes under a finger', () => {
  const ruler = (start: number, round: number) => (
    <Ruler name="sleep" label="Sen" unit="h" rulerLabel="Miarka" scale={SCALE} start={start} rest={7} round={round} />
  )
  const { rerender } = render(ruler(6, 0))
  const slider = screen.getByRole('slider')
  fireEvent.pointerDown(slider, { clientX: 100 })
  rerender(ruler(8, 1))
  fireEvent.pointerMove(slider, { clientX: 100 - SCALE.gap })
  expect(screen.getByLabelText('Sen')).toHaveValue(8.5)
})

it('says and moves on from a number finer than 0.01 as it is, when its precision is finer', () => {
  const scale = { step: 0.1, gap: 14, labelEvery: 1, longEvery: 1, min: 0.001, max: 100 }
  render(<Ruler name="distance" label="Dystans" unit="km" rulerLabel="Miarka" scale={scale} precision={0.001} start={0.085} rest={1} />)
  const [field, slider] = [screen.getByLabelText('Dystans'), screen.getByRole('slider')]
  expect(slider).toHaveAttribute('aria-valuenow', '0.085')
  expect(slider).toHaveAttribute('aria-valuetext', '0.085')
  fireEvent.change(field, { target: { value: '0.046' } })
  fireEvent.keyDown(slider, { key: 'ArrowRight' })
  expect(field).toHaveValue(0.1)
})
