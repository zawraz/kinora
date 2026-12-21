import { v, type Infer } from 'convex/values'

export const vRole = v.union(v.literal('coach'), v.literal('client'))
export type Role = Infer<typeof vRole>
export const ROLES: readonly Role[] = ['coach', 'client']
