import { setupGoogle } from '@convex-dev/auth/methods/google/server'
import { setupConvexAuth } from '@convex-dev/auth/server'
import { components, internal } from './_generated/api'
import { env } from './_generated/server'
import { signInOrigins } from './model/signInOrigins'

const auth = setupConvexAuth({ component: components.auth })
export const { signOut, refreshSession, isAuthenticated } = auth

export const { startSignInWithGoogle, completeSignInWithGoogle } = setupGoogle(auth, {
  component: components.authGoogle,
  allowedRedirectOrigins: signInOrigins(env.SITE_URL, env.PREVIEW_SITE),
}).attachUserCallbacks({ createUser: internal.users.createUser, onSignIn: internal.users.onSignIn })
