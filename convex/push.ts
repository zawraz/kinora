'use node'

import { v } from 'convex/values'
import webpush from 'web-push'
import { internal } from './_generated/api'
import { env, internalAction } from './_generated/server'
import { NOTIFICATIONS, vNotification } from './model/notifications'

/** Who to turn to about the notifications, which the services that carry them ask for. */
const SENDER = 'https://getkinora.netlify.app'
/** How long one waits for a device that is off, in seconds: after that it is no news. */
const KEPT_FOR = 3 * 24 * 60 * 60
/** The same for one that says “tomorrow”. */
const KEPT_FOR_A_DAY = 24 * 60 * 60
/** The answers that mean that this device takes no more of them. */
const GONE = [404, 410]

/** Sends a notification to each device where someone turned them on, or to the one given, in the language of the app there. */
export const send = internalAction({
  args: { userId: v.id('users'), kind: vNotification, path: v.string(), deviceId: v.optional(v.id('pushDevices')) },
  returns: v.null(),
  handler: async (ctx, { userId, kind, path, deviceId }) => {
    const { VAPID_PUBLIC_KEY: publicKey, VAPID_PRIVATE_KEY: privateKey } = env
    if (!publicKey || !privateKey) return null
    const devices = await ctx.runQuery(internal.notifications.devices, { userId, deviceId })
    const answers = await Promise.all(
      devices.map(async ({ id, endpoint, p256dh, auth, language }) => {
        try {
          await webpush.sendNotification(
            { endpoint, keys: { p256dh, auth } },
            JSON.stringify({ ...NOTIFICATIONS[kind][language], language, path }),
            { vapidDetails: { subject: SENDER, publicKey, privateKey }, TTL: kind === 'noteSoon' ? KEPT_FOR_A_DAY : KEPT_FOR, urgency: 'normal', timeout: 10_000 },
          )
          return null
        } catch (error) {
          const status = (error as { statusCode?: number }).statusCode
          if (status !== undefined && GONE.includes(status)) return id
          // Neither the address nor the keys: whoever has them could send to the device.
          console.error(`A notification was not sent: ${status ?? (error as Error).name}`)
          return null
        }
      }),
    )
    const gone = answers.filter((id) => id !== null)
    if (gone.length > 0) await ctx.runMutation(internal.notifications.forget, { ids: gone })
    return null
  },
})
