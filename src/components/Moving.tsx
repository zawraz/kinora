import { Component, createElement, useMemo, useReducer, type ComponentProps, type ReactNode, type Ref } from 'react'
import { motion, moves } from '../lib/motion'
import { Announce } from '../lib/moves'

type Tag = 'div' | 'ul' | 'ol' | 'li' | 'form' | 'section' | 'fieldset' | 'main' | 'article' | 'p'

type Own = {
  /** Only children that match this selector come in and leave with motion. */
  only?: string
  /** Its children are still loading: what comes next is there at once. */
  isStill?: boolean
  /** Its children are put in another order by hand, which has moved them already. */
  isByHand?: boolean
}

/**
 * An element whose children come, go and change places the way everything in the app does: what leaves fades
 * out, the rest slides into its place, and what comes fades in once there is room. It stays as it is for
 * its own first children, and for those who asked for less motion.
 */
export function Moving<T extends Tag = 'div'>({ as, ref, ...props }: { as?: T } & Own & ComponentProps<T>) {
  const [, announce] = useReducer((times: number) => times + 1, 0)
  const value = useMemo(() => () => announce(), [])
  return (
    <Announce value={value}>
      <Watched tag={as ?? 'div'} outerRef={ref as Ref<HTMLElement>} {...props} />
    </Announce>
  )
}

/** Where a child was on the screen, from the corner of the box; `isPlaced` when the others don't make room for it. */
type Place = { left: number; top: number; width: number; height: number; isPlaced: boolean; isHidden: boolean }
type Before = { places: Map<HTMLElement, Place>; height: number; panel: number }

const LEAVING = 'data-leaving'

/**
 * What moves in this change of the screen, all over it. It starts together, once every `Moving` has looked at
 * where things end up: one that has started already would show the others around it a height that isn't the last.
 */
const next = { starts: [] as ((delay: number) => void)[], isLeaving: false, isAsked: false, held: new Map<Element, HTMLElement>() }

/** Once React is done, and before anything is drawn. */
function askToStart() {
  if (next.isAsked) return
  next.isAsked = true
  queueMicrotask(() => {
    const { starts, held } = next
    const delay = next.isLeaving ? motion().ahead : 0
    Object.assign(next, { starts: [], isLeaving: false, isAsked: false, held: new Map() })
    starts.forEach((start) => start(delay))
    // By now all that closes is as tall as it was.
    held.forEach((each) => each.remove())
  })
}

/** What leaves goes first, wherever it is: the rest waits, so that nothing goes one way and then back. */
function startTogether(start: (delay: number) => void, isLeaving: boolean) {
  next.starts.push(start)
  next.isLeaving ||= isLeaving
  askToStart()
}

/**
 * With less to scroll, the browser scrolls back as soon as anyone measures. Keeps what is scrolled around the
 * box as long as it is until all has started, with something that takes no room.
 */
function holdScroll(box: HTMLElement) {
  for (let each: Element | null = box; each; each = each.parentElement) {
    if (each.scrollTop <= 0 || next.held.has(each)) continue
    const end = document.createElement('div')
    end.setAttribute(LEAVING, '')
    end.setAttribute('aria-hidden', 'true')
    Object.assign(end.style, { position: 'absolute', top: `${each.scrollHeight - 1}px`, left: '0', width: '1px', height: '1px' })
    ;(each === document.documentElement ? document.body : each).append(end)
    next.held.set(each, end)
    askToStart()
  }
}

const panelOf = (box: HTMLElement) => box.closest('dialog')?.firstElementChild as HTMLElement | null | undefined

/** What is only hidden stays where it is, for React: a copy fades out instead. */
function copyOf(child: HTMLElement) {
  const copy = child.cloneNode(true) as HTMLElement
  copy.hidden = false
  for (const each of [copy, ...copy.querySelectorAll('[id]')]) each.removeAttribute('id')
  return copy
}

/** A class, as only that can look at the screen just before it changes. */
class Watched extends Component<Own & { tag: Tag; outerRef?: Ref<HTMLElement>; children?: ReactNode }> {
  box: HTMLElement | null = null
  running = new Set<Animation>()
  /** The sheet whose height is kept. */
  panel: HTMLElement | null = null

  setBox = (box: HTMLElement | null) => {
    const last = this.box
    this.box = box
    this.give(this.props.outerRef, box, last)
  }

  give(ref: Ref<HTMLElement> | undefined, box: HTMLElement | null, last: HTMLElement | null = null) {
    if (typeof ref === 'function') ref(box)
    // Another element may have it by now.
    else if (ref && (box || ref.current === last)) ref.current = box
  }

  children() {
    // A sheet isn't among the others, wherever it is written.
    return ([...this.box!.children] as HTMLElement[]).filter((child) => !child.hasAttribute(LEAVING) && child.tagName !== 'DIALOG')
  }

  places() {
    const box = this.box!.getBoundingClientRect()
    return new Map(
      this.children().map((child) => {
        const { left, top, width, height } = child.getBoundingClientRect()
        const isPlaced = ['absolute', 'fixed'].includes(getComputedStyle(child).position)
        return [child, { left: left - box.left, top: top - box.top, width, height, isPlaced, isHidden: !!child.hidden }]
      }),
    )
  }

  getSnapshotBeforeUpdate({ isStill }: Own): Before | null {
    if (isStill || !this.box || !moves()) return null
    holdScroll(this.box)
    return {
      places: this.places(),
      height: this.box.getBoundingClientRect().height,
      panel: panelOf(this.box)?.getBoundingClientRect().height ?? 0,
    }
  }

  componentDidUpdate({ outerRef }: { outerRef?: Ref<HTMLElement> }, _state: unknown, before: Before | null) {
    const { only, isByHand } = this.props
    if (outerRef !== this.props.outerRef) {
      if (outerRef && typeof outerRef !== 'function' && outerRef.current === this.box) outerRef.current = null
      this.give(this.props.outerRef, this.box)
    }
    if (!before) return
    const box = this.box!
    const children = this.children()
    const isMoving = (child: HTMLElement) => !only || child.matches(only)
    // One that is only hidden from now on leaves too, and one that no longer is comes.
    const left = [...before.places].filter(([child, { isHidden }]) => (!child.isConnected || child.hidden) && !isHidden && isMoving(child))
    const isNew = (child: HTMLElement) => !child.hidden && before.places.get(child)?.isHidden !== false
    const hasNew = children.some((child) => isNew(child) && isMoving(child))
    const stayed = [...before.places.keys()].filter((child) => child.isConnected)
    const isReordered = !isByHand && !only && children.filter((child) => !isNew(child)).some((child, index) => child !== stayed[index])
    if (left.length === 0 && !hasNew && !isReordered) return

    this.running.forEach((animation) => animation.cancel())
    const { height } = box.getBoundingClientRect()
    const { fade, ahead, close, glide, easeFade, easeGlide } = motion()
    left.forEach(([child, place]) => this.fadeOut(child.isConnected ? copyOf(child) : child, place, { duration: fade, easing: easeFade, fill: 'forwards' }))
    // A sheet stands on the bottom of the window: it keeps its height, so that nothing above moves.
    const panel = panelOf(box)
    if (panel && height < before.height - 0.5) {
      panel.style.minHeight = `${before.panel}px`
      this.panel = panel
      window.addEventListener('resize', this.release)
    }

    startTogether((delay) => {
      // Gone again, by another change right after this one.
      if (!box.isConnected) return
      // Those that only change places have nothing to wait for.
      const slide: KeyframeAnimationOptions =
        left.length === 0 && !hasNew
          ? { duration: glide, easing: easeGlide }
          : { duration: close, delay, easing: easeFade, fill: 'backwards' }
      if (Math.abs(before.height - height) >= 0.5) {
        // The limits are for a box whose height comes from its share of the room; the rest keeps the lines in it together.
        const tall = (height: number) => ({ height: `${height}px`, minHeight: `${height}px`, maxHeight: `${height}px`, alignContent: 'flex-start' })
        this.play(box, [tall(before.height), tall(height)], slide)
      }
      // Those inside have started by now, at the height they had, and so has this one: what they make room for moves
      // along with them, and what stands at the bottom with the bottom.
      this.places().forEach((to, child) => {
        if (child.hidden) return
        const from = before.places.get(child)
        if (!from || from.isHidden) {
          if (isMoving(child)) {
            this.play(child, [{ opacity: 0 }, {}], {
              duration: fade,
              delay: to.isPlaced ? 0 : delay + close - ahead,
              easing: easeFade,
              fill: 'backwards',
            })
          }
          return
        }
        const [x, y] = [from.left - to.left, from.top - to.top]
        if (to.isPlaced || (Math.abs(x) < 0.5 && Math.abs(y) < 0.5)) return
        this.play(child, [{ transform: `translate(${x}px, ${y}px)` }, { transform: 'none' }], slide)
      })
    }, left.length > 0)
  }

  componentWillUnmount() {
    this.release()
  }

  /** Lets the sheet have its own height again, such as when a phone is turned. */
  release = () => {
    window.removeEventListener('resize', this.release)
    this.panel?.style.removeProperty('min-height')
    this.panel = null
  }

  play(element: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
    const animation = element.animate(frames, options)
    this.running.add(animation)
    animation.onfinish = animation.oncancel = () => this.running.delete(animation)
  }

  /** React is done with the element: it is back only to fade where it was, out of reach and out of the way. */
  fadeOut(child: HTMLElement, { left, top, width, height, isPlaced }: Place, options: KeyframeAnimationOptions) {
    const box = this.box!
    child.setAttribute(LEAVING, '')
    child.removeAttribute('data-id')
    child.setAttribute('inert', '')
    child.setAttribute('aria-hidden', 'true')
    // A form that is sent meanwhile is without it.
    for (const field of child.querySelectorAll('[name], [required]')) {
      field.removeAttribute('name')
      field.removeAttribute('required')
    }
    box.append(child)
    // Out of the grid, a row no longer has its columns.
    const { gridTemplateColumns, columnGap } = getComputedStyle(box)
    if (getComputedStyle(child).gridTemplateColumns.startsWith('subgrid')) Object.assign(child.style, { gridTemplateColumns, columnGap })
    if (!isPlaced) {
      if (getComputedStyle(box).position === 'static') box.style.position = 'relative'
      Object.assign(child.style, {
        position: 'absolute',
        left: `${left - box.clientLeft + box.scrollLeft}px`,
        top: `${top - box.clientTop + box.scrollTop}px`,
        width: `${width}px`,
        height: `${height}px`,
        margin: '0',
        gridArea: 'auto',
      })
    }
    child.animate([{}, { opacity: 0 }], options).onfinish = () => {
      child.remove()
      if (!box.querySelector(`:scope > [${LEAVING}]`)) box.style.removeProperty('position')
    }
  }

  render() {
    const { tag, outerRef: _, only: _only, isStill: _isStill, isByHand: _isByHand, ...props } = this.props
    return createElement(tag, { ...props, ref: this.setBox })
  }
}
