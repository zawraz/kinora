import { useEffect, useState } from 'react'
import type { Done } from '../../convex/model/endurance'

/** The numbers of a whole endurance training, as the client enters them without the timer. */
export type Numbers = Pick<Done, 'meters' | 'seconds' | 'pulse'>

/** What was entered and isn't saved, by training and step, so that leaving for the timer doesn't lose it. */
const drafts = new Map<string, Numbers>()
const keyOf = (trainingId: string, step: string | null) => `${trainingId}:${step}`

export const forgetDoneDraft = (trainingId: string, step: string | null) => drafts.delete(keyOf(trainingId, step))

/** Those numbers, starting with what is saved already, or else with what was entered before. */
export function useDoneDraft(trainingId: string, step: string | null, done: Numbers | null) {
  const key = keyOf(trainingId, step)
  const [numbers, setNumbers] = useState<Numbers>(() => {
    const { meters, seconds, pulse } = done ?? drafts.get(key) ?? {}
    return { meters, seconds, pulse }
  })
  const isSaved = done !== null
  useEffect(() => {
    if (!isSaved) drafts.set(key, numbers)
  }, [key, numbers, isSaved])
  return { numbers, change: (fields: Numbers) => setNumbers((before) => ({ ...before, ...fields })) }
}
