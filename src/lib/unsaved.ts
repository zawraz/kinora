import { useLayoutEffect, useState } from 'react'

/** Who has something that would be lost with the page: open forms, kept drafts, videos on their way. */
const owners = new Set<object>()
const listeners = new Set<() => void>()

/** Says whether `owner` has something entered that isn't saved yet. */
export function setUnsaved(owner: object, isUnsaved: boolean) {
  if (owners.has(owner) === isUnsaved) return
  if (isUnsaved) owners.add(owner)
  else owners.delete(owner)
  for (const listener of listeners) listener()
}

/** Whether a reload would lose something. */
export const hasUnsaved = () => owners.size > 0

/** Tells when someone begins or stops having something unsaved. Returns what stops it. */
export const onUnsavedChange = (onChange: () => void) => {
  listeners.add(onChange)
  return () => void listeners.delete(onChange)
}

/**
 * For every form that isn't in a sheet: while it is on the screen with something entered and not saved,
 * the app doesn't reload itself to a new version. An open sheet stops that by itself.
 */
export function useUnsaved(isUnsaved: boolean) {
  const [owner] = useState(() => ({}))
  useLayoutEffect(() => setUnsaved(owner, isUnsaved), [owner, isUnsaved])
  useLayoutEffect(() => () => setUnsaved(owner, false), [owner])
}

/**
 * Drafts kept outside the components, so that leaving a screen doesn't lose them. They are unsaved, as
 * above, while any of them has something entered.
 */
export function draftsBy<Key, Draft>(isEntered: (draft: Draft) => boolean) {
  const drafts = new Map<Key, Draft>()
  const tell = () => setUnsaved(drafts, [...drafts.values()].some(isEntered))
  return {
    get: (key: Key) => drafts.get(key),
    set: (key: Key, draft: Draft) => {
      drafts.set(key, draft)
      tell()
    },
    delete: (key: Key) => {
      drafts.delete(key)
      tell()
    },
  }
}
