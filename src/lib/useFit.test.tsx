import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useFit } from './useFit'

function Card({ content }: { content: number }) {
  const { box, card } = useFit<HTMLDivElement, HTMLDivElement>()
  return (
    <div ref={box} data-testid="box">
      <div ref={card} data-content={content} />
    </div>
  )
}

describe('the sizes of a card', () => {
  afterEach(() => vi.restoreAllMocks())

  it('are the largest at which all of it is in sight, and grow back when there is less in it', () => {
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(500)
    // Each step takes 50 pixels off.
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
      const steps = this.parentElement!.dataset.fit!.split(' ').filter(Boolean).length
      return Math.max(500, Number(this.dataset.content) - 50 * steps)
    })
    const fit = () => screen.getByTestId('box').dataset.fit
    const { rerender } = render(<Card content={400} />)
    expect(fit()).toBe('')
    rerender(<Card content={600} />)
    expect(fit()).toBe('brief short')
    rerender(<Card content={9999} />)
    expect(fit()).toBe('brief short near tight alone')
    rerender(<Card content={510} />)
    expect(fit()).toBe('brief')
  })
})
