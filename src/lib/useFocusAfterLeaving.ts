import { useLayoutEffect, useRef } from 'react'

/**
 * For a list whose items leave it with the button that was pressed: the keyboard focus then goes to
 * the item that takes the place, else to the last one, else to what is shown without any (`rest`),
 * unless it has moved on. Each `<li>` needs `data-id` and, like `rest`, `tabIndex={-1}`.
 */
export function useFocusAfterLeaving<Rest extends HTMLElement>() {
  const list = useRef<HTMLUListElement>(null)
  const rest = useRef<Rest>(null)
  /** The item about to leave, and its place in the list. */
  const leaving = useRef<{ id: string; place: number } | null>(null)
  const itemOf = (id: string) => list.current?.querySelector<HTMLElement>(`:scope > [data-id="${id}"]`)

  /** Runs the change after which the item will be gone. */
  const leave = async (id: string, change: () => Promise<unknown>) => {
    const item = itemOf(id)
    leaving.current = { id, place: item ? [...list.current!.children].indexOf(item) : 0 }
    try {
      await change()
    } catch (error) {
      leaving.current = null
      throw error
    }
  }
  // The answer to the change comes before the list without the item, so this waits for that.
  useLayoutEffect(() => {
    if (!leaving.current || itemOf(leaving.current.id)) return
    const items = list.current?.children
    const near = items?.[leaving.current.place] ?? items?.[items.length - 1] ?? rest.current
    leaving.current = null
    if (document.activeElement === document.body) (near as HTMLElement | null)?.focus({ preventScroll: true })
  })

  return { list, rest, itemOf, leave }
}
