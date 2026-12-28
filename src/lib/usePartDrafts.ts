import { useState } from 'react'
import type { Part } from '../../convex/model/endurance'
import { draftOf, emptyDraft, partOf, withPart, type PartDraft } from './partDrafts'

/** The parts of an endurance form while they are filled in, one of them open at a time. */
export function usePartDrafts(
  parts: Part[] | undefined,
  /** What was filled in here before, instead of the `parts`. */
  kept?: PartDraft[],
  /** Whenever the person changes something, but not when a ruler only says where it starts. */
  onEdit?: () => void,
) {
  const [first] = useState<PartDraft[]>(() => (parts ? parts.map(draftOf) : [emptyDraft(0, 'main')]))
  const [drafts, setDrafts] = useState(kept ?? first)
  const firstMain = drafts.findIndex(({ role }) => role === 'main')
  const main = drafts[firstMain]!
  // `takesFocus` when a button did it that is gone then, and with it the keyboard focus.
  const [{ open, takesFocus }, setOpened] = useState({ open: main.key, takesFocus: false })
  const openPart = (key: number) => setOpened({ open: key, takesFocus: true })
  const [isUnfinished, setIsUnfinished] = useState(false)

  const change = (key: number, fields: Partial<PartDraft>) => {
    const now = drafts.find((draft) => draft.key === key)
    if (now && Object.entries(fields).some(([name, value]) => now[name as keyof PartDraft] !== value)) onEdit?.()
    setDrafts((before) => before.map((draft) => (draft.key === key ? { ...draft, ...fields } : draft)))
  }

  return {
    drafts,
    /** Whether they are no longer those it began with. */
    isChanged: JSON.stringify(drafts) !== JSON.stringify(first),
    /** The parts that are filled in so far, for the drawing. */
    filled: drafts.flatMap((draft) => partOf(draft) ?? []),
    main,
    open,
    takesFocus,
    openPart,
    isUnfinished,
    change,
    /** Makes the main part steady, or intervals. An untouched one gets the level usual for that. */
    setShape: (isIntervals: boolean) => {
      if (isIntervals === main.isIntervals) return
      const isUntouched = partOf(main) === null
      change(main.key, { isIntervals, ...(isUntouched && { level: emptyDraft(0, 'main', isIntervals).level }) })
      setOpened({ open: main.key, takesFocus: false })
    },
    add: (role: Part['role'], isIntervals = false) => {
      const added = emptyDraft(Math.max(...drafts.map(({ key }) => key)) + 1, role, isIntervals)
      setDrafts(withPart(drafts, added))
      onEdit?.()
      openPart(added.key)
    },
    remove: (key: number) => {
      const left = drafts.filter((draft) => draft.key !== key)
      setDrafts(left)
      onEdit?.()
      openPart(left.find(({ role }) => role === 'main')!.key)
    },
    /** The parts to save; null when one isn't filled in, which is then opened. */
    finish: (): Part[] | null => {
      const missing = drafts.find((draft) => partOf(draft) === null)
      setIsUnfinished(!!missing)
      if (missing && missing.key !== open) openPart(missing.key)
      return missing ? null : drafts.map((draft) => partOf(draft)!)
    },
  }
}
