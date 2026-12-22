import { useMutation } from 'convex/react'
import { ConvexError } from 'convex/values'
import { useState } from 'react'
import { api } from '../../convex/_generated/api'
import { goTo, planPath } from './path'
import { useSaving } from './useSaving'

/** Starts a client's next plan and opens it. A client has one draft at a time. */
export function usePrepare() {
  const start = useMutation(api.programs.prepare)
  const [hasDraft, setHasDraft] = useState(false)
  const { save, state } = useSaving(async (args: Parameters<typeof start>[0]) => {
    setHasDraft(false)
    try {
      goTo(planPath(await start(args)))
    } catch (error) {
      setHasDraft(error instanceof ConvexError && error.data?.code === 'DRAFT_EXISTS')
      throw error
    }
  })
  return { prepare: save, state, hasDraft }
}
