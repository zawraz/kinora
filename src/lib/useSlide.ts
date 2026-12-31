import { useLayoutEffect, useRef, type RefObject } from 'react'
import { motion, moves } from './motion'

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
    if (!moves()) return
    const { glide, easeGlide } = motion()
    for (const item of items) {
      const from = before.places.get(item.dataset.id!)
      const to = places.get(item.dataset.id!)!
      if (!from || (from.left === to.left && from.top === to.top)) continue
      item.animate([{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: 'none' }], {
        duration: glide,
        easing: easeGlide,
      })
    }
  })
}
