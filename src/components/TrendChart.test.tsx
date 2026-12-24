import { render, screen } from '@testing-library/react'
import { expect, it } from 'vitest'
import { TrendChart } from './TrendChart'

const LEVELS = [{ value: 0, label: 'Złe' }, { value: 1, label: 'Dobre' }]
const POINTS = [
  { day: '2027-01-04', value: 1 },
  { day: '2027-01-11', value: 0 },
  { day: '2027-01-25', value: 1 },
]

it('draws a dot for each entry and breaks where one is missing, between its two dates', () => {
  const { container } = render(<TrendChart label="Samopoczucie" points={POINTS} levels={LEVELS} every={7} from="10 sty" to="31 sty" />)
  expect(screen.getByRole('img', { name: 'Samopoczucie' })).toBeInTheDocument()
  expect(container.querySelectorAll('[data-dot]')).toHaveLength(3)
  expect(container.querySelectorAll('line')).toHaveLength(1)
  expect(screen.getByText('10 sty')).toBeInTheDocument()
  expect(screen.getByText('31 sty')).toBeInTheDocument()
  expect(screen.getAllByText('Dobre').at(-1)).toHaveStyle({ top: '0%' })
  expect(screen.getAllByText('Złe').at(-1)).toHaveStyle({ top: '100%' })
})

it('has one date for one entry, and nothing without any', () => {
  const { container, rerender } = render(<TrendChart label="" points={POINTS.slice(0, 1)} levels={LEVELS} from="10 sty" to="10 sty" />)
  expect(screen.getAllByText('10 sty')).toHaveLength(1)
  rerender(<TrendChart label="" points={[]} levels={LEVELS} from="" to="" />)
  expect(container).toBeEmptyDOMElement()
})
