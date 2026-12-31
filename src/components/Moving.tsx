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
type Place = { left: number; top: number; width: number; height: number; isPlaced: boolean }
type Before = { places: Map<HTMLElement, Place>; height: number; panel: number }

const LEAVING = 'data-leaving'

/** What has begun to make room in this change of the screen, all over it, and whether anything leaves in it. */
const now = { waiting: [] as Animation[], isLeaving: false }

/** What leaves goes first, also in another `Moving`: otherwise what is between one that closes and one that opens would bounce. */
function waitForLeaving(ahead: number) {
  now.isLeaving = true
  for (const { effect } of now.waiting) effect?.updateTiming({ delay: Number(effect.getTiming().delay) + ahead })
  now.waiting = []
}
const panelOf = (box: HTMLElement) => box.closest('dialog')?.firstElementChild as HTMLElement | null | undefined

/** A class, as only that can look at the screen just before it changes. */
class Watched extends Component<Own & { tag: Tag; outerRef?: Ref<HTMLElement>; children?: ReactNode }> {
  box: HTMLElement | null = null
  running = new Set<Animation>()

  setBox = (box: HTMLElement | null) => {
    this.box = box
    this.give(this.props.outerRef, box)
  }

  give(ref: Ref<HTMLElement> | undefined, box: HTMLElement | null) {
    if (typeof ref === 'function') ref(box)
    // Another element may have it by now.
    else if (ref && (box || !ref.current?.isConnected)) ref.current = box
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
        return [child, { left: left - box.left, top: top - box.top, width, height, isPlaced }]
      }),
    )
  }

  getSnapshotBeforeUpdate({ isStill }: Own): Before | null {
    if (isStill || !this.box || !moves()) return null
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
    const left = [...before.places.keys()].filter((child) => !child.isConnected && isMoving(child))
    const isNew = (child: HTMLElement) => !before.places.has(child)
    const hasNew = children.some((child) => isNew(child) && isMoving(child))
    const stayed = [...before.places.keys()].filter((child) => child.isConnected)
    const isReordered = !isByHand && !only && children.filter((child) => !isNew(child)).some((child, index) => child !== stayed[index])
    if (left.length === 0 && !hasNew && !isReordered) return

    this.running.forEach((animation) => animation.cancel())
    const height = box.getBoundingClientRect().height
    const places = this.places()
    const { fade, ahead, close, glide, easeFade, easeGlide } = motion()
    if (left.length > 0 && !now.isLeaving) waitForLeaving(ahead)
    // Before anything is drawn, but after everything else that changes together with this.
    queueMicrotask(() => {
      now.waiting = []
      now.isLeaving = false
    })
    const delay = now.isLeaving ? ahead : 0
    // Those that only change places have nothing to wait for.
    const slide: KeyframeAnimationOptions =
      left.length === 0 && !hasNew
        ? { duration: glide, easing: easeGlide }
        : { duration: close, delay, easing: easeFade, fill: 'backwards' }

    left.forEach((child) => this.fadeOut(child, before.places.get(child)!, { duration: fade, easing: easeFade, fill: 'forwards' }))
    places.forEach((to, child) => {
      const from = before.places.get(child)
      if (!from) {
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
    if (Math.abs(before.height - height) < 0.5) return
    // The limits are for a box whose height comes from its share of the room; the rest keeps the lines in it together.
    const tall = (height: number) => ({ height: `${height}px`, minHeight: `${height}px`, maxHeight: `${height}px`, alignContent: 'flex-start' })
    this.play(box, [tall(before.height), tall(height)], slide)
    // A sheet stands on the bottom of the window: it keeps its height, so that nothing above moves.
    const panel = panelOf(box)
    if (panel && height < before.height) {
      panel.style.minHeight = `${before.panel}px`
      window.addEventListener('resize', this.release)
    }
  }

  componentWillUnmount() {
    this.release()
  }

  /** Lets the sheet have its own height again, such as when a phone is turned. */
  release = () => {
    window.removeEventListener('resize', this.release)
    if (this.box) panelOf(this.box)?.style.removeProperty('min-height')
  }

  play(element: HTMLElement, frames: Keyframe[], options: KeyframeAnimationOptions) {
    const animation = element.animate(frames, options)
    this.running.add(animation)
    if (!now.isLeaving) now.waiting.push(animation)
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
    box.append(child)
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
