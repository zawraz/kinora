import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, expect, it, vi } from 'vitest'
import { BODY_PARTS } from '../../../convex/model/bodyParts'
import { LAYERS } from '../../lib/muscles'
import { setPhone } from '../../test/phone'
import { BodyLayers } from './BodyLayers'

const button = (name: string) => screen.getByRole('button', { name })
const isOn = (name: string) => button(name).getAttribute('aria-pressed') === 'true'
const lists = () => screen.getAllByRole('heading', { level: 2 }).flatMap((title) => [...(title.closest('section')?.querySelectorAll('button[aria-pressed].bg-quiet') ?? [])])
afterEach(() => vi.unstubAllGlobals())

it('has the parts of the library on the surface, once each, and 23 muscles under it', () => {
  expect(LAYERS.surface.map(({ id }) => id).toSorted()).toEqual([...BODY_PARTS].toSorted())
  expect(LAYERS.surface.every(({ sides }) => sides.length > 0)).toBe(true)
  expect(new Set(LAYERS.deep.map(({ id }) => id)).size).toBe(23)
})

it('names the parts on the surface without numbers, and says what the chosen one does', async () => {
  const { container } = render(<BodyLayers />)
  expect(isOn('Wierzch')).toBe(true)
  expect(screen.getByText('Dotknij mięśnia, żeby zobaczyć jego nazwę.')).toBeInTheDocument()
  expect(new Set(lists().map(({ textContent }) => textContent)).size).toBe(17)
  expect(container.textContent).not.toMatch(/\d/)

  await userEvent.click(button('Czworogłowe uda'))
  expect(isOn('Czworogłowe uda')).toBe(true)
  expect(screen.getByRole('heading', { name: 'Czworogłowe uda' })).toBeInTheDocument()
  expect(screen.getByText('Prostują kolano.')).toBeInTheDocument()
  expect(container.querySelectorAll('path.fill-signal')).toHaveLength(2)
})

it('shows the deep layer, where a tap on the figure chooses too', async () => {
  const { container } = render(<BodyLayers />)
  await userEvent.click(button('Klatka'))
  await userEvent.click(button('Głąb'))
  // What was chosen on the surface is not in this layer.
  expect(screen.queryByText('Wypycha ręce do przodu i zbliża je do siebie.')).not.toBeInTheDocument()
  expect(container.querySelectorAll('path.fill-card-b')).toHaveLength(46)

  const { shape } = LAYERS.deep.find(({ id }) => id === 'piriformis')!
  fireEvent.click(container.querySelector(`path[d="${shape}"]`)!)
  expect(isOn('Gruszkowaty')).toBe(true)
  expect(screen.getByText('Obraca udo na zewnątrz i stabilizuje biodro.')).toBeInTheDocument()
})

it('shows one side at a time on a phone, and turns to that of the muscle chosen', async () => {
  setPhone()
  render(<BodyLayers />)
  expect(isOn('Przód')).toBe(true)
  await userEvent.click(button('Pośladki'))
  expect(isOn('Tył')).toBe(true)
  // Seen from both sides, so it stays.
  await userEvent.click(button('Barki'))
  expect(isOn('Tył')).toBe(true)
  await userEvent.click(button('Klatka'))
  expect(isOn('Przód')).toBe(true)
})
