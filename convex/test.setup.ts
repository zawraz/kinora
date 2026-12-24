/// <reference types="vite/client" />
import { registerCore, sessionIdentity } from '@convex-dev/auth/test'
import { registerGoogleOauth } from '@convex-dev/auth/components/google/test'
import { convexTest } from 'convex-test'
import type { TransactionLimits } from 'convex/server'
import { components } from './_generated/api'
import type { Role } from './model/roles'
import schema from './schema'

const modules = import.meta.glob('./**/*.ts')

/** An empty backend with the sign-in components mounted. With `limits` a function that reads or writes more fails, as in Convex. */
export function setupTest(limits: boolean | TransactionLimits = false) {
  const t = convexTest({ schema, modules, transactionLimits: limits })
  registerCore(t)
  registerGoogleOauth(t)
  return t
}

/** Adds a user with a real session. `as` calls functions as them. */
export async function signInAs(t: ReturnType<typeof setupTest>, fields: { name?: string; role?: Role; isAdmin?: boolean } = {}) {
  const userId = await t.run(async (ctx) => await ctx.db.insert('users', fields))
  const tokens = await t.run(async (ctx) => {
    await ctx.runMutation(components.auth.public.markUserIdCreated, { userId })
    return await ctx.runMutation(components.auth.public._internal_dangerous_signIn, {
      claims: { method: 'google', profile: {} },
      componentPath: 'authGoogle',
      userId,
      accessTokenTtlSeconds: 60,
      refreshInactivityTimeoutSeconds: 3600,
      sessionMaxLifetimeSeconds: 3600,
    })
  })
  return { userId, as: t.withIdentity(sessionIdentity(tokens)) }
}
