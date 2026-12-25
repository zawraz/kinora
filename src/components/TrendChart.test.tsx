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

it('draws very many dots at once when it is large, with one line through all of them', () => {
  const points = Array.from({ length: 400 }, (_, index) => ({ day: new Date(Date.UTC(2026, 0, 1 + index)).toISOString().slice(0, 10), value: index % 2 }))
  const { container, rerender } = render(<TrendChart label="" points={points} levels={LEVELS} from="a" to="b" isLarge />)
  const [line, dots] = [...container.querySelectorAll('path')].map((path) => path.getAttribute('d')!)
  expect(line!.match(/M/g)).toHaveLength(1)
  expect(line!.match(/L/g)).toHaveLength(399)
  expect(dots!.match(/M/g)).toHaveLength(400)
  expect(container.querySelectorAll('[data-dot]')).toHaveLength(1)
  // The weekly report's own graphs stay as they are.
  rerender(<TrendChart label="" points={points} levels={LEVELS} from="a" to="b" />)
  expect(container.querySelectorAll('[data-dot]')).toHaveLength(400)
})
