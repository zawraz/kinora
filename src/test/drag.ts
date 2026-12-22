import { act, fireEvent } from '@testing-library/react'

/** Puts the items of a list where a layout would, as jsdom has none: in `columns`, each 300 by 70. */
export function layOut(items: HTMLElement[], columns = 1) {
  const rows = Math.ceil(items.length / columns)
  items[0]!.parentElement!.getBoundingClientRect = () => DOMRect.fromRect({ width: columns * 310 - 10, height: rows * 80 - 10 })
  for (const [index, item] of items.entries()) {
    item.getBoundingClientRect = () =>
      DOMRect.fromRect({ x: (index % columns) * 310, y: Math.floor(index / columns) * 80, width: 300, height: 70 })
  }
}

/** Holds a grip and moves the pointer by `x` and `y`. Returns how to let go, which every drag has to end with. */
export async function drag(grip: HTMLElement, x: number, y: number) {
  const pointer = { isPrimary: true, button: 0, pointerId: 1 }
  fireEvent.pointerDown(grip, { ...pointer, clientX: 0, clientY: 0 })
  // The first move only picks the item up.
  for (const part of [0.5, 1]) {
    fireEvent.pointerMove(document, { ...pointer, clientX: x * part, clientY: y * part })
    await act(() => new Promise((done) => setTimeout(done, 20)))
  }
  return async () => {
    fireEvent.pointerUp(document, pointer)
    // The library swallows clicks for a moment after a drag.
    await act(() => new Promise((done) => setTimeout(done, 80)))
  }
}
