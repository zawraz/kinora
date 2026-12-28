import { fireEvent, render, screen } from '@testing-library/react'
import { CircleAlert } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import { useOpenTip } from '../lib/useOpenTip'
import { Badge, BadgeLine, TipBadge } from './Badge'

const badgeOf = (text: string) => screen.getByText(text).closest('.border-2')!

describe('a badge', () => {
  it('has the same height, outline and shadow in all three kinds, and only an icon alone is a square', () => {
    render(
      <>
        <Badge icon={CircleAlert} label="Alone" />
        <Badge icon={CircleAlert} count={2} label="Counted" isDark />
        <Badge word="Worse" icon={CircleAlert} isDark />
        <Badge word="Massage" />
      </>,
    )
    const all = ['Alone', 'Counted', 'Worse', 'Massage'].map(badgeOf)
    for (const badge of all) expect(badge).toHaveClass('h-6', 'md:h-6.5', 'min-w-6', 'border-2', 'shadow-[2px_2px_0_var(--color-ink)]')
    expect(all.map((badge) => badge.classList.contains('px-1.5'))).toEqual([false, true, true, true])
    expect(all.map((badge) => badge.classList.contains('bg-ink'))).toEqual([false, true, true, false])
  })

  it('says its label instead of its icon and count', () => {
    render(<Badge icon={CircleAlert} count={2} label="Counted" />)
    expect(screen.getByText('Counted')).toHaveClass('sr-only')
    expect(screen.getByText('2')).toHaveAttribute('aria-hidden')
  })
})

function Two() {
  const { open, toggle } = useOpenTip()
  return (
    <BadgeLine>
      {['first', 'second'].map((id) => (
        <TipBadge key={id} id={id} icon={CircleAlert} label={id} tip={`about ${id}`} isOpen={open === id} onToggle={() => toggle(id)} />
      ))}
    </BadgeLine>
  )
}

describe('a badge with a tooltip', () => {
  const button = (name: string) => screen.getByRole('button', { name })

  it('opens one at a time, and closes on a click elsewhere or escape', () => {
    render(<Two />)
    fireEvent.click(button('first'))
    expect(button('first')).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(button('second'))
    expect(button('first')).toHaveAttribute('aria-expanded', 'false')
    expect(button('second')).toHaveAttribute('aria-expanded', 'true')
    fireEvent.click(document.body)
    expect(button('second')).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(button('first'))
    fireEvent.keyDown(document, { key: 'Escape' })
    expect(button('first')).toHaveAttribute('aria-expanded', 'false')
  })

  it('is described by its tooltip', () => {
    render(<Two />)
    expect(button('first')).toHaveAccessibleDescription(/about first/)
  })
})
