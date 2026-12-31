import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Sheet } from '../components/Sheet'

/** A browser where a letter is half as wide as it is high, in a space of 200 by 48 px. */
beforeEach(() => {
  const heightOf = (title: HTMLElement) => {
    const size = parseFloat(title.style.fontSize || '1.25') * 16
    const lines = Math.ceil((title.textContent!.length * size * 0.5) / 200)
    return Math.min(lines, Number(title.style.webkitLineClamp) || lines) * size * 1.15
  }
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(48)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    const title = this.matches('h2') ? this : this.querySelector<HTMLElement>(':scope > h2')
    return title ? heightOf(title) : 0
  })
  const style = window.getComputedStyle
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => {
    if (!element.matches('h2')) return style(element)
    const size = parseFloat((element as HTMLElement).style.fontSize || '1.25') * 16
    return { fontSize: `${size}px`, lineHeight: `${size * 1.15}px` } as CSSStyleDeclaration
  })
})
afterEach(() => vi.restoreAllMocks())

const sheet = (title: string) => (
  <Sheet title={title} onClose={() => {}}>
    Serie
  </Sheet>
)
const title = () => screen.getByRole('heading')

it('leaves a title that fits as it is, and makes a longer one only as small as it has to be', () => {
  const { rerender } = render(sheet('Przysiad'))
  expect(title().style.fontSize).toBe('')
  rerender(sheet('Wyciskanie hantli jednorącz na ławce poziomej'))
  expect(parseFloat(title().style.fontSize) * 16).toBe(17)
  expect(title().style.webkitLineClamp).toBe('')
  // Back to its full size.
  rerender(sheet('Przysiad'))
  expect(title().style.fontSize).toBe('')
})

it('stops at 14 px, and ends one that is still too long after the last line there is room for', () => {
  const long = 'Marsz farmera z dwoma ciężkimi kettlebellami, czterdzieści metrów tam i z powrotem, bez przerwy'
  render(sheet(long))
  expect(title().style.fontSize).toBe('0.875rem')
  expect(title().style.webkitLineClamp).toBe('2')
  // All of it is still there to be read out.
  expect(title()).toHaveTextContent(long)
})
