import { act, fireEvent, render, screen } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Moving } from './Moving'
import { MOVES, useMoves } from '../lib/moves'

type Played = { element: HTMLElement; frames: Keyframe[]; options: KeyframeAnimationOptions; animation: Animation }
let played: Played[] = []

/** A browser that plays animations, for someone who wants them, where every child is 40 px high under the last one. */
function withMotion({ wants = true } = {}) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('no-preference') && wants,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
  Element.prototype.animate = function (this: HTMLElement, frames, options) {
    const timing = { ...(options as KeyframeAnimationOptions) }
    const effect = { getTiming: () => timing, updateTiming: (next: object) => Object.assign(timing, next) }
    const animation = { cancel: () => {}, onfinish: null, oncancel: null, effect } as unknown as Animation
    played.push({ element: this, frames: frames as Keyframe[], options: timing, animation })
    return animation
  }
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const there = [...(this.parentElement?.children ?? [])].filter((each) => !each.hasAttribute('data-leaving'))
    const height = this.dataset.testid === 'box' ? 40 * [...this.children].filter((each) => !each.hasAttribute('data-leaving')).length : 40
    return { left: 0, top: this.dataset.testid === 'box' ? 0 : 40 * there.indexOf(this), width: 100, height } as DOMRect
  })
}

const of = (element: HTMLElement) => played.filter((each) => each.element === element).map(({ frames }) => frames)
const list = (names: string[], props = {}) => (
  <Moving as="ul" data-testid="box" {...props}>
    {names.map((name) => (
      <li key={name}>
        <button name={name}>{name}</button>
      </li>
    ))}
  </Moving>
)
const row = (name: string) => screen.getByText(name).closest('li')!

beforeEach(() => {
  played = []
  withMotion()
})
afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  Reflect.deleteProperty(Element.prototype, 'animate')
})

it('fades out what leaves, out of reach, and slides the rest into its place', () => {
  const { rerender } = render(list(['a', 'b', 'c']))
  const [a, b, c] = [row('a'), row('b'), row('c')]
  expect(played).toEqual([])
  rerender(list(['a', 'c']))

  expect(b).toBeInTheDocument()
  expect(b).toHaveAttribute('inert')
  expect(screen.queryByRole('button', { name: 'b' })).not.toBeInTheDocument()
  expect(b.querySelector('[name]')).toBeNull()
  expect(of(b)).toEqual([[{}, { opacity: 0 }]])
  expect(of(a)).toEqual([])
  expect(of(c)).toEqual([[{ transform: 'translate(0px, 40px)' }, { transform: 'none' }]])
  expect(of(screen.getByTestId('box'))[0]).toMatchObject([{ height: '120px' }, { height: '80px' }])

  act(() => played.find(({ element }) => element === b)!.animation.onfinish!({} as AnimationPlaybackEvent))
  expect(b).not.toBeInTheDocument()
})

it('makes room for what comes, which then fades in', () => {
  const { rerender } = render(list(['a', 'c']))
  rerender(list(['a', 'b', 'c']))
  expect(of(row('b'))).toEqual([[{ opacity: 0 }, {}]])
  expect(of(row('c'))).toEqual([[{ transform: 'translate(0px, -40px)' }, { transform: 'none' }]])
})

it('starts to make room together with whatever else makes room for what leaves', () => {
  document.documentElement.style.cssText = '--time-fade: 140ms; --time-fade-ahead: 100ms; --time-close: 300ms; --time-glide: 450ms'
  const two = (first: string[], second: string[]) => (
    <>
      {list(first)}
      <Moving as="ul">
        {second.map((name) => (
          <li key={name}>{name}</li>
        ))}
      </Moving>
    </>
  )
  const { rerender } = render(two(['a'], ['c', 'd']))
  rerender(two(['a', 'b'], ['d']))
  const timesOf = (element: HTMLElement) => played.filter((each) => each.element === element).map(({ options }) => options.delay)
  expect(timesOf(screen.getByTestId('box'))).toEqual([100])
  expect(timesOf(row('d'))).toEqual([100])
  expect(timesOf(row('b'))).toEqual([300])
  document.documentElement.style.cssText = ''
})

it('slides what changes places, unless that was done by hand', () => {
  const { rerender } = render(list(['a', 'b']))
  rerender(list(['b', 'a']))
  expect(of(row('b'))).toEqual([[{ transform: 'translate(0px, 40px)' }, { transform: 'none' }]])
  played = []
  rerender(list(['a', 'b'], { isByHand: true }))
  expect(played).toEqual([])
})

it('moves nothing for those who asked for less motion', () => {
  withMotion({ wants: false })
  const { rerender } = render(list(['a', 'b']))
  rerender(list(['b']))
  expect(screen.queryByText('a')).not.toBeInTheDocument()
  expect(played).toEqual([])
})

it('moves nothing when what was loading is there', () => {
  const { rerender } = render(list([], { isStill: true }))
  rerender(list(['a']))
  expect(played).toEqual([])
  rerender(list(['a', 'b']))
  expect(of(row('b'))).toHaveLength(1)
})

it('can leave all but some of its children alone', () => {
  const page = (hasFailed: boolean) => (
    <Moving only={MOVES} data-testid="box">
      {hasFailed ? <p data-moves>failed</p> : <div>fine</div>}
    </Moving>
  )
  const { rerender } = render(page(false))
  rerender(page(true))
  expect(screen.queryByText('fine')).not.toBeInTheDocument()
  expect(of(screen.getByText('failed'))).toHaveLength(1)
})

it('gives its element to whoever wants it by now', () => {
  const ref = { current: null as HTMLDivElement | null }
  const two = (first: boolean) => (
    <>
      <Moving ref={first ? ref : undefined}>a</Moving>
      <Moving ref={first ? undefined : ref}>b</Moving>
    </>
  )
  const { rerender } = render(two(true))
  expect(ref.current).toHaveTextContent('a')
  rerender(two(false))
  expect(ref.current).toHaveTextContent('b')
  rerender(two(true))
  expect(ref.current).toHaveTextContent('a')
})

it('notices a component inside that replaces itself, once it is told', () => {
  function Question() {
    const [isAsking, setIsAsking] = useState(false)
    const move = useMoves()
    const ask = () => {
      move()
      setIsAsking(true)
    }
    return isAsking ? <p>Sure?</p> : <button onClick={ask}>Delete</button>
  }
  render(
    <Moving>
      <Question />
    </Moving>,
  )
  const button = screen.getByRole('button')
  fireEvent.click(button)
  expect(of(button)).toEqual([[{}, { opacity: 0 }]])
  expect(of(screen.getByText('Sure?'))).toHaveLength(1)
})

it('keeps the height of a sheet that something leaves', () => {
  const sheet = (names: string[]) => (
    <dialog open>
      <div data-testid="panel">{list(names)}</div>
    </dialog>
  )
  const { rerender } = render(sheet(['a', 'b']))
  rerender(sheet(['a']))
  expect(screen.getByTestId('panel').style.minHeight).toBe('40px')
  fireEvent(window, new Event('resize'))
  expect(screen.getByTestId('panel').style.minHeight).toBe('')
})
