import { useMutation } from 'convex/react'
import { useState } from 'react'
import { api } from '../../convex/_generated/api'
import type { Role } from '../../convex/model/roles'

/** Saves the user's role. The app shows the right screen by itself once it is saved. */
export function useChooseRole() {
  const chooseRole = useMutation(api.users.chooseRole)
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle')

  const choose = async (role: Role) => {
    setState('saving')
    try {
      await chooseRole({ role })
      setState('idle')
    } catch (error) {
      console.error('Saving the role failed:', error)
      setState('failed')
    }
  }

  return { choose, state }
}
