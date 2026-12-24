import { useState } from 'react'

type Item = { id: string; at: number }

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

/** The items of a list sorted by time, with the open one in its place when it is no longer among them. */
export function withOpen<T extends Item>(items: T[], open: T | undefined, first: 'newest' | 'oldest'): T[] {
  if (!open || items.some(({ id }) => id === open.id)) return items
  const next = items.findIndex(({ at }) => (first === 'newest' ? at < open.at : at > open.at))
  return next === -1 ? [...items, open] : items.toSpliced(next, 0, open)
}
