import { useLayoutEffect, useRef, type RefObject } from 'react'

/** Where each item was, by its `data-id`, without what a drag or an animation adds. */
type Places = Map<string, { left: number; top: number }>

/**
 * Items of `list` that change places because of new data slide to the new ones. `order` is their ids;
 * with `isByHand`, the drag that changed it has moved them already.
 */
export function useSlide(list: RefObject<HTMLElement | null>, order: string, isByHand: boolean): void {
  const last = useRef<{ order: string; places: Places }>({ order, places: new Map() })
  useLayoutEffect(() => {
    const items = [...(list.current?.querySelectorAll<HTMLElement>(':scope > [data-id]') ?? [])]
    const places: Places = new Map(items.map((item) => [item.dataset.id!, { left: item.offsetLeft, top: item.offsetTop }]))
    const before = last.current
    last.current = { order, places }
    if (order === before.order || isByHand) return
    if (!window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) return
    for (const item of items) {
      const from = before.places.get(item.dataset.id!)
      const to = places.get(item.dataset.id!)!
      if (!from || (from.left === to.left && from.top === to.top)) continue
      item.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: 'none' }], glide(item))
    }
  })
}

/** The app's own time and curve for what glides, from index.css. */
function glide(item: HTMLElement) {
  const style = getComputedStyle(item)
  const time = style.getPropertyValue('--time-glide').trim()
  // A build may write it in seconds.
  return { duration: parseFloat(time) * (time.endsWith('ms') ? 1 : 1000), easing: style.getPropertyValue('--ease-glide').trim() }
}
