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
    const animation = { cancel: () => {}, onfinish: null, oncancel: null } as unknown as Animation
    played.push({ element: this, frames: frames as Keyframe[], options: options as KeyframeAnimationOptions, animation })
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
/** Everything that moves starts together, once React is done. */
const started = () => act(async () => {})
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

it('fades out what leaves, out of reach, and slides the rest into its place', async () => {
  const { rerender } = render(list(['a', 'b', 'c']))
  const [a, b, c] = [row('a'), row('b'), row('c')]
  expect(played).toEqual([])
  rerender(list(['a', 'c']))
  await started()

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

it('makes room for what comes, which then fades in', async () => {
  const { rerender } = render(list(['a', 'c']))
  rerender(list(['a', 'b', 'c']))
  await started()
  expect(of(row('b'))).toEqual([[{ opacity: 0 }, {}]])
  expect(of(row('c'))).toEqual([[{ transform: 'translate(0px, -40px)' }, { transform: 'none' }]])
})

it('starts to make room together with whatever else makes room for what leaves', async () => {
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
  await started()
  const timesOf = (element: HTMLElement) => played.filter((each) => each.element === element).map(({ options }) => options.delay)
  expect(timesOf(screen.getByTestId('box'))).toEqual([100])
  expect(timesOf(row('d'))).toEqual([100])
  expect(timesOf(row('b'))).toEqual([300])
  document.documentElement.style.cssText = ''
})

it('slides what changes places, unless that was done by hand', async () => {
  const { rerender } = render(list(['a', 'b']))
  rerender(list(['b', 'a']))
  await started()
  expect(of(row('b'))).toEqual([[{ transform: 'translate(0px, 40px)' }, { transform: 'none' }]])
  played = []
  rerender(list(['a', 'b'], { isByHand: true }))
  await started()
  expect(played).toEqual([])
})

it('moves nothing for those who asked for less motion', async () => {
  withMotion({ wants: false })
  const { rerender } = render(list(['a', 'b']))
  rerender(list(['b']))
  await started()
  expect(screen.queryByText('a')).not.toBeInTheDocument()
  expect(played).toEqual([])
})

it('moves nothing when what was loading is there', async () => {
  const { rerender } = render(list([], { isStill: true }))
  rerender(list(['a']))
  await started()
  expect(played).toEqual([])
  rerender(list(['a', 'b']))
  await started()
  expect(of(row('b'))).toHaveLength(1)
})

it('can leave all but some of its children alone', async () => {
  const page = (hasFailed: boolean) => (
    <Moving only={MOVES} data-testid="box">
      {hasFailed ? <p data-moves>failed</p> : <div>fine</div>}
    </Moving>
  )
  const { rerender } = render(page(false))
  rerender(page(true))
  await started()
  expect(screen.queryByText('fine')).not.toBeInTheDocument()
  expect(of(screen.getByText('failed'))).toHaveLength(1)
})

it('gives its element to whoever wants it by now', async () => {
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
  await started()
  expect(ref.current).toHaveTextContent('b')
  rerender(two(true))
  await started()
  expect(ref.current).toHaveTextContent('a')
  rerender(<p>none</p>)
  await started()
  expect(ref.current).toBeNull()
})

it('counts what is only hidden as gone, and has a copy of it fade', async () => {
  const page = (isHidden: boolean) => (
    <Moving data-testid="box">
      <p id="first" hidden={isHidden}>
        first
      </p>
      <p>second</p>
    </Moving>
  )
  const { rerender } = render(page(false))
  const first = screen.getByText('first')
  rerender(page(true))
  await started()
  const copy = screen.getAllByText('first').find((each) => each !== first)!
  expect(copy).toHaveAttribute('inert')
  expect(copy).not.toHaveAttribute('id')
  expect(copy).toBeVisible()
  expect(first).not.toBeVisible()

  played = []
  rerender(page(false))
  await started()
  expect(of(first)).toEqual([[{ opacity: 0 }, {}]])
})

it('notices a component inside that replaces itself, once it is told', async () => {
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
  await started()
  expect(of(button)).toEqual([[{}, { opacity: 0 }]])
  expect(of(screen.getByText('Sure?'))).toHaveLength(1)
})

it('leaves no empty space in a sheet that something leaves: it shrinks along', async () => {
  const sheet = (names: string[]) => (
    <dialog open>
      <div data-testid="panel">{list(names)}</div>
    </dialog>
  )
  const { rerender } = render(sheet(['a', 'b']))
  rerender(sheet(['a']))
  await started()
  expect(of(screen.getByTestId('box'))[0]).toMatchObject([{ height: '80px' }, { height: '40px' }])
  expect(screen.getByTestId('panel').style.minHeight).toBe('')
})

it('keeps the page where it is scrolled to until all has started, when there will be less of it', async () => {
  const page = (names: string[]) => <div data-testid="page">{list(names)}</div>
  const { rerender } = render(page(['a', 'b', 'c']))
  const scrolled = screen.getByTestId('page')
  const box = screen.getByTestId('box')
  const isHeld = () => !!scrolled.querySelector(':scope > [data-leaving]')
  scrolled.scrollTop = 60
  const rect = vi.mocked(HTMLElement.prototype.getBoundingClientRect)
  const measure = rect.getMockImplementation()!
  // The browser scrolls back as soon as anyone measures, unless the page is still as long, or what closes is as tall.
  rect.mockImplementation(function (this: HTMLElement) {
    if (box.children.length < 3 && !isHeld() && of(box).length === 0) scrolled.scrollTop = 20
    return measure.call(this)
  })
  rerender(page(['a']))
  expect(isHeld()).toBe(true)
  await started()
  expect(isHeld()).toBe(false)
  expect(of(box)[0]).toMatchObject([{ height: '120px' }, { height: '40px' }])
  expect(scrolled.scrollTop).toBe(60)

  // Also when nothing moves after all.
  rerender(page(['a']))
  await started()
  expect(isHeld()).toBe(false)
})
