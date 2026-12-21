import { useMutation } from 'convex/react'
import { api } from '../../convex/_generated/api'
import type { Role } from '../../convex/model/roles'
import { useSaving } from './useSaving'

/** Saves the user's role. The app shows the right screen by itself once it is saved. */
export function useChooseRole() {
  const chooseRole = useMutation(api.users.chooseRole)
  const { save, state } = useSaving((role: Role) => chooseRole({ role }))
  return { choose: save, state }
}
