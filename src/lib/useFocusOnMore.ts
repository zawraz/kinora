import { useLayoutEffect, useRef, type RefObject } from 'react'

const idOf = (item: Element) => item.getAttribute('data-id')!

/**
 * For the "Show more" of a list, which may go once the rest is loaded: the keyboard focus moves to the
 * first of the items that came, unless it has moved on. Call what it returns when the button is
 * pressed. Each `<li>` needs `data-id` and `tabIndex={-1}`. `isAll` tells that no more will come.
 */
export function useFocusOnMore(list: RefObject<HTMLUListElement | null>, isAll: boolean) {
  const waiting = useRef<{ button: HTMLElement; known: Set<string> } | null>(null)
  useLayoutEffect(() => {
    if (!waiting.current) return
    const { button, known } = waiting.current
    const items = [...(list.current?.children ?? [])]
    // Not one that has just come to the top: the older ones follow those that were here.
    const first = items.findIndex((item) => known.has(idOf(item)))
    const next = items.slice(first + 1).find((item) => !known.has(idOf(item)))
    if (!next && !isAll) return
    waiting.current = null
    const { activeElement } = document
    if (activeElement !== button && activeElement !== document.body) return
    ;((next ?? items.at(-1)) as HTMLElement | undefined)?.focus({ preventScroll: true })
  })
  return (button: HTMLElement) => {
    waiting.current = { button, known: new Set([...(list.current?.children ?? [])].map(idOf)) }
  }
}
