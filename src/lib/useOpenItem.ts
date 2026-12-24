import { useState } from 'react'

/** `date` is the day it is about, in a list sorted by that first. */
type Item = { id: string; at: number; date?: string }

/**
 * The item of a list whose form is open, as it was last seen there: it may leave the list meanwhile,
 * and what is being typed would go with it. Show it with `withOpen`.
 */
export function useOpenItem<T extends Item>(items: readonly T[], id: T['id'] | null): T | undefined {
  const [kept, setKept] = useState<T>()
  const seen = id === null ? undefined : items.find((item) => item.id === id)
  if (seen && seen !== kept) setKept(seen)
  return seen ?? (kept?.id === id ? kept : undefined)
}

const isOlder = (a: Item, b: Item) => (a.date === b.date ? a.at < b.at : (a.date ?? '') < (b.date ?? ''))

/** The items of a list sorted by time, with the open one in its place when it is no longer among them. */
export function withOpen<T extends Item>(items: T[], open: T | undefined, first: 'newest' | 'oldest'): T[] {
  if (!open || items.some(({ id }) => id === open.id)) return items
  const next = items.findIndex((item) => (first === 'newest' ? isOlder(item, open) : isOlder(open, item)))
  return next === -1 ? [...items, open] : items.toSpliced(next, 0, open)
}
