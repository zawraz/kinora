import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Moon, Smile } from 'lucide-react'
import { useState } from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { setPhone } from '../test/phone'
import { FoldingBlock } from './FoldingBlock'

function Blocks() {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <ul>
      {[{ name: 'Sen', icon: Moon }, { name: 'Forma', icon: Smile }].map(({ name, icon }) => (
        <FoldingBlock
          key={name}
          icon={icon}
          title={name}
          summary={`Skrót: ${name}`}
          isOpen={open === name}
          onToggle={() => setOpen(open === name ? null : name)}
        >
          Treść: {name}
        </FoldingBlock>
      ))}
    </ul>
  )
}
afterEach(() => vi.unstubAllGlobals())

it('folds on a phone, with one open at a time', async () => {
  setPhone()
  render(<Blocks />)
  const button = (name: RegExp) => screen.getByRole('button', { name })
  expect(screen.getByText('Skrót: Sen')).toBeInTheDocument()
  expect(screen.queryByText(/^Treść/)).not.toBeInTheDocument()
  await userEvent.click(button(/^Sen/))
  expect(button(/^Sen/)).toHaveAttribute('aria-expanded', 'true')
  expect(screen.getByText('Treść: Sen')).toBeVisible()
  await userEvent.click(button(/^Forma/))
  expect(screen.queryByText('Treść: Sen')).not.toBeInTheDocument()
  expect(screen.getByText('Treść: Forma')).toBeVisible()
  await userEvent.click(button(/^Forma/))
  expect(screen.queryByText(/^Treść/)).not.toBeInTheDocument()
})

it('is always open on a computer, with nothing to press', () => {
  render(<Blocks />)
  expect(screen.getAllByText(/^Treść/)).toHaveLength(2)
  expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(2)
  expect(screen.queryByRole('button')).not.toBeInTheDocument()
  expect(screen.queryByText(/^Skrót/)).not.toBeInTheDocument()
})
