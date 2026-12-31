import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { Leaving } from './Leaving'

const sheet = (isGone: boolean) => (
  <dialog open>
    <div data-testid="panel">
      <Leaving isGone={isGone}>
        <button>5</button>
      </Leaving>
    </div>
  </dialog>
)

it('takes what has left out of reach, and only fades and closes for those who want motion', () => {
  const { rerender } = render(sheet(false))
  const button = screen.getByRole('button')
  expect(button.closest('[inert]')).toBeNull()
  rerender(sheet(true))
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
  expect(button.closest('[inert]')).not.toBeNull()
  for (let element = button.parentElement!; element.dataset.testid !== 'panel'; element = element.parentElement!) {
    expect(element.className).not.toMatch(/(^|\s)(transition|duration|delay)/)
  }
})

it('holds no height in the sheet, which shrinks along', () => {
  const { rerender } = render(sheet(false))
  rerender(sheet(true))
  expect(screen.getByTestId('panel').style.minHeight).toBe('')
})
