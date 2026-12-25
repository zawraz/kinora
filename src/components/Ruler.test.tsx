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
