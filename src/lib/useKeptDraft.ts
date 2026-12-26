import { useEffect, useState } from 'react'
import { keepDraft, keptDraft } from './path'

/**
 * What `keepDraft` left on this screen before another one was opened from it; null otherwise. Read
 * once: what is filled in from then on is kept anew.
 */
export function useKeptDraft<T>(): T | null {
  const [kept] = useState(() => keptDraft<T>())
  useEffect(() => {
    if (keptDraft() !== null) keepDraft(null)
  }, [])
  return kept
}
