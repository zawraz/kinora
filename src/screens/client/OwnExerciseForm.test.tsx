import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, it, vi } from 'vitest'
import { t } from '../../test/t'
import { OwnExerciseForm } from './OwnExerciseForm'

vi.mock('convex/react', () => ({ useQuery: () => undefined, useMutation: () => vi.fn() }))

const steps = () => screen.getAllByRole('textbox', { name: /\d$/ }).map((box) => (box as HTMLTextAreaElement).value)
const removeStep = (number: number) => screen.getByRole('button', { name: t('own.removeStep', { number }) })

it('takes out the step that was pressed, and the keyboard focus is then on the button of the next one', async () => {
  render(<OwnExerciseForm onSaved={() => {}} onCancel={() => {}} onRemoved={() => {}} />)
  const add = screen.getByRole('button', { name: t('own.addStep') })
  await userEvent.click(add)
  await userEvent.click(add)
  for (const [index, text] of ['one', 'two', 'three'].entries()) {
    await userEvent.type(screen.getByLabelText(t('own.step', { number: index + 1 })), text)
  }
  const second = screen.getByLabelText(t('own.step', { number: 2 }))
  const third = screen.getByLabelText(t('own.step', { number: 3 }))
  await userEvent.click(removeStep(2))
  expect(steps()).toEqual(['one', 'three'])
  // The box itself is gone, not only what was in it: it is what fades out.
  expect(second).not.toBeInTheDocument()
  expect(third).toBeInTheDocument()
  expect(removeStep(2)).toHaveFocus()
})
