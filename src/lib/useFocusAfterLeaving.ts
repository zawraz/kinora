import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import { itemsOf } from './itemsOf'

/** The item the focus was on, and its place in the list. */
type Watched = { id: string; place: number; isLeaving: boolean; on: string; isDone?: boolean }

/**
 * For a list whose items leave it, or move in it, with the button that has the keyboard focus, which
 * is then lost. Each `<li>` needs `data-id` and, like `rest`, `tabIndex={-1}`.
 *
 * - `leave` is for a change after which the item is gone: the focus goes to the item that takes the
 *   place, else to the last one, else to what is shown without any (`rest`).
 * - `keep` is for closing the form of an item: a change may move the item, now or a moment later, and
 *   the focus stays on its button with `data-opener`, or on what else `on` selects in it, such as a
 *   box that moved the item. When the item is gone, it is as with `leave`.
 *
 * Neither takes the focus from where it has moved on to. For a list that is not shown at all without
 * items, `elsewhere` is what gets the focus then, in place of `rest`.
 */
export function useFocusAfterLeaving<Rest extends HTMLElement>(elsewhere?: RefObject<HTMLElement | null>) {
  const list = useRef<HTMLUListElement>(null)
  const rest = useRef<Rest>(null)
  const watched = useRef<Watched | null>(null)
  // Renders once more when a change that may leave the item in the list is done.
  const [, setDone] = useState(0)
  const itemOf = (id: string) => list.current?.querySelector<HTMLElement>(`:scope > [data-id="${id}"]`)
  const watch = (id: string, isLeaving: boolean, on = '[data-opener]') => {
    const item = itemOf(id)
    watched.current = { id, place: item ? itemsOf(list.current).indexOf(item) : 0, isLeaving, on }
  }

  /**
   * Runs the change after which the item will be gone. With `mayStay`, it may also stay, and then it
   * is no longer watched once the change is done. Only for a change whose answer comes after the
   * list with it.
   */
  const leave = async (id: string, change: () => Promise<unknown>, { mayStay = false } = {}) => {
    watch(id, true)
    try {
      await change()
    } catch (error) {
      // Another item may be watched by now.
      if (watched.current?.id === id) watched.current = null
      throw error
    }
    if (mayStay && watched.current?.id === id) {
      watched.current.isDone = true
      setDone((times) => times + 1)
    }
  }
  /** Call it when the item's form closes, or before a change that moves it. */
  const keep = (id: string, on?: string) => {
    // One that is being deleted is watched already.
    if (watched.current?.id !== id || !watched.current.isLeaving) watch(id, false, on)
  }

  // The answer to the change may come before the list with it, so this waits for that.
  useLayoutEffect(() => {
    if (!watched.current) return
    const { id, place, isLeaving, on, isDone } = watched.current
    const item = itemOf(id)
    if (item && isLeaving && !isDone) return
    if (!item || isDone) watched.current = null
    if (document.activeElement !== document.body) return
    const items = itemsOf(list.current)
    const near = item
      ? (item.querySelector(on) ?? item)
      : (items[place] ?? items.at(-1) ?? rest.current ?? elsewhere?.current)
    ;(near as HTMLElement | null)?.focus({ preventScroll: true })
  })

  // Whatever the person does next, the focus is where they want it.
  useEffect(() => {
    const release = () => {
      if (!watched.current?.isLeaving) watched.current = null
    }
    document.addEventListener('pointerdown', release, true)
    document.addEventListener('keydown', release, true)
    return () => {
      document.removeEventListener('pointerdown', release, true)
      document.removeEventListener('keydown', release, true)
    }
  }, [])

  return { list, rest, itemOf, leave, keep }
}
