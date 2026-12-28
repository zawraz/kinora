import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { Sheet } from './Sheet'

afterEach(() => {
  delete (Element.prototype as { animate?: unknown }).animate
})

it('fades to its info with the curve all fades share', () => {
  const animate = vi.fn((..._: unknown[]) => ({ cancel: () => {} }))
  Element.prototype.animate = animate as unknown as typeof Element.prototype.animate
  render(
    <Sheet title="Przysiad" info={{ label: 'Jak wykonać', content: 'Stań prosto.' }} onClose={() => {}}>
      Serie
    </Sheet>,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Jak wykonać' }))
  // `--time-fade` and `--ease-fade` in index.css.
  expect(animate).toHaveBeenCalledWith({ opacity: 0 }, expect.objectContaining({ duration: 140, easing: 'ease' }))
})
