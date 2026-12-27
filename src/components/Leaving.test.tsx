import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Leaving } from './Leaving'

afterEach(() => vi.restoreAllMocks())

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

it('keeps the height the sheet had, also without motion', () => {
  // As the browser would measure it: the closed part takes no room.
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const isOpen = this.querySelector('[inert]') === null || this.querySelector<HTMLElement>('[style*="1fr"]') !== null
    return { height: isOpen ? 500 : 438 } as DOMRect
  })
  const { rerender } = render(sheet(false))
  expect(screen.getByTestId('panel').style.minHeight).toBe('')
  rerender(sheet(true))
  expect(screen.getByTestId('panel').style.minHeight).toBe('500px')
  // Another size of the window, such as a phone that is turned, gives the sheet another height.
  fireEvent(window, new Event('resize'))
  expect(screen.getByTestId('panel').style.minHeight).toBe('')
})

it('leaves no listener behind', () => {
  const [add, remove] = [vi.spyOn(window, 'addEventListener'), vi.spyOn(window, 'removeEventListener')]
  const { rerender, unmount } = render(sheet(false))
  rerender(sheet(true))
  unmount()
  const added = add.mock.calls.filter(([type]) => type === 'resize')
  expect(added.length).toBeGreaterThan(0)
  for (const [, listener] of added) expect(remove).toHaveBeenCalledWith('resize', listener)
})
