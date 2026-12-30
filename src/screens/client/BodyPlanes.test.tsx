import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { FIGURE } from '../../../convex/model/bodyFigure'
import { CHAINS, linesOf, PLANES } from '../../lib/chains'
import { setPhone } from '../../test/phone'
import { BodyPlanes } from './BodyPlanes'

const button = (name: string | RegExp) => screen.getByRole('button', { name })
const isOn = (name: string | RegExp) => button(name).getAttribute('aria-pressed') === 'true'
const muscles = () => within(screen.getByRole('list')).getAllByRole('button').map(({ textContent }) => textContent)
/** Two pixels for a unit of the figure, with its corner at 0, 0. */
beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, width: FIGURE.width * 2, height: FIGURE.height * 2 } as DOMRect)
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

it('has two chains for each plane, each with all three parts of the body', () => {
  for (const plane of PLANES) expect(CHAINS.filter((chain) => chain.plane === plane)).toHaveLength(2)
  for (const { spots } of CHAINS) {
    expect(new Set(spots.map(({ limb }) => limb)).size).toBe(3)
    expect(new Set(spots.map(({ muscle }) => muscle)).size).toBe(spots.length)
    expect(spots.map(({ number }) => number)).toEqual(spots.map((_, index) => index + 1))
  }
})

it('joins the arm to the nearest point of the trunk, and one point alone to nothing', () => {
  const front = CHAINS[0]!.spots
  const [arm, trunk, joint] = linesOf(front)
  expect(arm).toHaveLength(3)
  expect(trunk).toHaveLength(6)
  expect(joint).toEqual([front.find(({ muscle }) => muscle === 'frontShoulder')!.place, front.find(({ muscle }) => muscle === 'chest')!.place])
  expect(linesOf(front.slice(0, 1))).toEqual([])
  expect(linesOf([])).toEqual([])
})

it('starts with the first chain, and goes on with the arrows or the list', async () => {
  render(<BodyPlanes />)
  expect(screen.getByRole('combobox', { name: 'Taśma' })).toHaveDisplayValue('Zgięcie')
  expect(muscles()).toEqual(['1Zginacze szyi', '2Klatka', '3Prosty brzucha', '4Biodrowo-lędźwiowy', '5Prosty uda', '6Piszczelowy przedni', '7Przedni bark', '8Biceps i ramienny', '9Zginacze przed\u00adramienia'])
  expect(button('Poprzednia taśma')).toBeDisabled()

  await userEvent.click(button('Następna taśma'))
  expect(muscles()).toContain('5Dwugłowe uda')
  await userEvent.selectOptions(screen.getByRole('combobox'), 'Rotacja na zewnątrz')
  expect(muscles()).toContain('1Odwracacz')
  expect(button('Następna taśma')).toBeDisabled()
})

it('chooses the point nearest to a tap, and none far from all of them', () => {
  const { container } = render(<BodyPlanes />)
  const front = container.querySelector('[aria-hidden].relative')!
  const tap = (x: number, y: number) => fireEvent.click(front, { clientX: (x - FIGURE.left) * 2, clientY: (y - FIGURE.top) * 2 })
  tap(30, 30)
  expect(screen.queryByRole('button', { pressed: true, name: /^\d/ })).not.toBeInTheDocument()
  tap(123, 108)
  expect(isOn(/^2 ?Klatka$/)).toBe(true)
})

it('hides a part of the body with what was chosen in it, and keeps the numbers', async () => {
  render(<BodyPlanes />)
  await userEvent.click(button(/^2 ?Klatka$/))
  await userEvent.click(button('Kończyny górne'))
  await userEvent.click(button('Tułów'))
  expect(muscles()).toEqual(['4Biodrowo-lędźwiowy', '5Prosty uda', '6Piszczelowy przedni'])
  await userEvent.click(button('Kończyny górne'))
  expect(isOn(/^2 ?Klatka$/)).toBe(false)
})

it('names the chosen muscle on a phone and turns the figure to its side', async () => {
  setPhone()
  render(<BodyPlanes />)
  expect(screen.getByText('Dotknij punktu, żeby zobaczyć jego mięsień.')).toBeInTheDocument()
  // This chain is only at the back, the next one on both sides.
  await userEvent.click(button('Następna taśma'))
  expect(isOn('Tył')).toBe(true)
  await userEvent.click(button('Następna taśma'))
  expect(isOn('Przód')).toBe(true)
  await userEvent.click(button(/^6 ?Pośladkowy średni$/))
  expect(isOn('Tył')).toBe(true)
  expect(screen.getByText('Pośladkowy średni', { selector: 'p' })).toBeInTheDocument()
})
