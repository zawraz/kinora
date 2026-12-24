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
