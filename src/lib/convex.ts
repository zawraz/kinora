import { ConvexReactClient } from 'convex/react'

const url = import.meta.env.VITE_CONVEX_URL as string | undefined

/** The backend client; null without VITE_CONVEX_URL (tests, or a checkout with no `.env.local`). */
export const convex = url ? new ConvexReactClient(url) : null
