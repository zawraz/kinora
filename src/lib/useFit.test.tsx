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
    // Each smaller size takes 50 pixels off, and each card less behind it 20.
    vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
      const words = this.parentElement!.dataset.fit!.split(' ')
      const saved = { brief: 50, short: 50, near: 20, tight: 50, alone: 20 }
      return Math.max(500, Number(this.dataset.content) - words.reduce((sum, word) => sum + (saved[word as keyof typeof saved] ?? 0), 0))
    })
    const fit = () => screen.getByTestId('box').dataset.fit
    const { rerender } = render(<Card content={400} />)
    expect(fit()).toBe('')
    rerender(<Card content={600} />)
    expect(fit()).toBe('brief short')
    rerender(<Card content={620} />)
    expect(fit()).toBe('brief short near')
    // The smallest sizes make room for the cards behind it again.
    rerender(<Card content={650} />)
    expect(fit()).toBe('brief short tight')
    rerender(<Card content={670} />)
    expect(fit()).toBe('brief short near tight')
    rerender(<Card content={9999} />)
    expect(fit()).toBe('brief short near tight alone')
    rerender(<Card content={510} />)
    expect(fit()).toBe('brief')
  })
})
