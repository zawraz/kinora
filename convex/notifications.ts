import { ConvexError, v } from 'convex/values'
import { env, internalMutation, internalQuery, mutation, query } from './_generated/server'
import { currentRemarks, settledRemarks } from './model/comments'
import { devicesOf, isPushAddress, MAX_DEVICES, vLanguage } from './model/notifications'
import { currentUser, requireUser } from './model/users'

/**
 * Whether the signed-in client has notifications on at this device, by the address its browser has for
 * them. Null for anyone else, and where they aren't set up (see the README).
 */
export const here = query({
  args: { endpoint: v.optional(v.string()) },
  returns: v.union(
    v.null(),
    v.object({
      /** What a browser needs to turn them on. */
      publicKey: v.string(),
      /** The language they come in; null while they are off here. */
      language: v.union(vLanguage, v.null()),
      /** Whether the client has ever written to their coach: after the first time the app offers notifications. */
      hasWritten: v.boolean(),
    }),
  ),
  handler: async (ctx, { endpoint }) => {
    const user = await currentUser(ctx)
    const publicKey = env.VAPID_PUBLIC_KEY
    if (user?.role !== 'client' || !publicKey || !env.VAPID_PRIVATE_KEY) return null
    const device =
      endpoint === undefined
        ? null
        : await ctx.db
            .query('pushDevices')
            .withIndex('by_endpoint', (q) => q.eq('endpoint', endpoint))
            .unique()
    const written = (await currentRemarks(ctx, user._id).first()) ?? (await settledRemarks(ctx, user._id).first())
    return { publicKey, language: device?.userId === user._id ? device.language : null, hasWritten: written !== null }
  },
})

/** Turns them on for the signed-in client at this device, or changes their language there. */
export const turnOn = mutation({
  args: { endpoint: v.string(), p256dh: v.string(), auth: v.string(), language: vLanguage },
  returns: v.null(),
  handler: async (ctx, { endpoint, p256dh, auth, language }) => {
    const { _id: userId, role } = await requireUser(ctx)
    if (role !== 'client') throw new ConvexError({ code: 'NOT_A_CLIENT' })
    if (!isPushAddress(endpoint) || p256dh.length > 200 || auth.length > 100) throw new ConvexError({ code: 'NOT_A_DEVICE' })
    // Someone else may have been signed in here before; the device is now this person's.
    const known = await ctx.db
      .query('pushDevices')
      .withIndex('by_endpoint', (q) => q.eq('endpoint', endpoint))
      .unique()
    if (known) {
      await ctx.db.patch('pushDevices', known._id, { userId, p256dh, auth, language })
      return null
    }
    const devices = await devicesOf(ctx, userId).take(MAX_DEVICES)
    if (devices.length === MAX_DEVICES) await ctx.db.delete('pushDevices', devices[0]!._id)
    await ctx.db.insert('pushDevices', { userId, endpoint, p256dh, auth, language })
    return null
  },
})

/** Turns them off at one device of the signed-in user. */
export const turnOff = mutation({
  args: { endpoint: v.string() },
  returns: v.null(),
  handler: async (ctx, { endpoint }) => {
    const { _id: userId } = await requireUser(ctx)
    const device = await ctx.db
      .query('pushDevices')
      .withIndex('by_endpoint', (q) => q.eq('endpoint', endpoint))
      .unique()
    if (device?.userId === userId) await ctx.db.delete('pushDevices', device._id)
    return null
  },
})

const vDevice = v.object({
  id: v.id('pushDevices'),
  endpoint: v.string(),
  p256dh: v.string(),
  auth: v.string(),
  language: vLanguage,
})

/** Where to send someone's notifications, for `push.send`. */
export const devices = internalQuery({
  args: { userId: v.id('users') },
  returns: v.array(vDevice),
  handler: async (ctx, { userId }) => {
    const rows = await devicesOf(ctx, userId).take(MAX_DEVICES)
    return rows.map(({ _id: id, endpoint, p256dh, auth, language }) => ({ id, endpoint, p256dh, auth, language }))
  },
})

/** Forgets devices whose browser takes no more notifications, as after it was told to block them. */
export const forget = internalMutation({
  args: { ids: v.array(v.id('pushDevices')) },
  returns: v.null(),
  handler: async (ctx, { ids }) => {
    for (const id of ids) if (await ctx.db.get('pushDevices', id)) await ctx.db.delete('pushDevices', id)
    return null
  },
})
