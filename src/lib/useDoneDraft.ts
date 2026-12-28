import { useState } from 'react'
import type { Done } from '../../convex/model/endurance'
import { draftsBy } from './unsaved'

/** The numbers of a whole endurance training, as the client enters them without the timer. */
export type Numbers = Pick<Done, 'meters' | 'seconds' | 'pulse'>

/** What was entered and isn't saved, by training and step, so that leaving for the timer doesn't lose it. */
const drafts = draftsBy<string, Numbers>((numbers) => Object.values(numbers).some((number) => number !== undefined))
const keyOf = (trainingId: string, step: string | null) => `${trainingId}:${step}`

export const forgetDoneDraft = (trainingId: string, step: string | null) => drafts.delete(keyOf(trainingId, step))

/**
 * Those numbers, starting with what is saved already, or else with what was entered before. They belong to
 * their step: when the client gets to the next one, it starts with its own.
 */
export function useDoneDraft(trainingId: string, step: string | null, done: Numbers | null) {
  const key = keyOf(trainingId, step)
  const start = () => {
    const { meters, seconds, pulse } = done ?? drafts.get(key) ?? {}
    return { key, numbers: { meters, seconds, pulse } as Numbers }
  }
  const [entered, setEntered] = useState(start)
  if (entered.key !== key) setEntered(start())
  const { numbers } = entered
  const change = (fields: Numbers) => {
    if (!done) drafts.set(key, { ...numbers, ...drafts.get(key), ...fields })
    setEntered((before) => (before.key === key ? { key, numbers: { ...before.numbers, ...fields } } : before))
  }
  return { numbers, change }
}
