import { defineApp } from 'convex/server'
import { v } from 'convex/values'
import auth from '@convex-dev/auth/convex.config.js'
import authGoogle from '@convex-dev/auth/components/google/convex.config.js'

const app = defineApp({
  env: {
    AUTH_GOOGLE_CLIENT_ID: v.string(),
    AUTH_GOOGLE_CLIENT_SECRET: v.string(),
    /** Where the app is served, e.g. https://getkinora.netlify.app. Unset: the local dev server. */
    SITE_URL: v.optional(v.string()),
    /** The Netlify site whose deploy previews may sign in. Set on the development deployment only. */
    PREVIEW_SITE: v.optional(v.string()),
    /** Google addresses of the admins, separated by commas. */
    ADMIN_EMAILS: v.optional(v.string()),
    /** The pair of keys that signs notifications. Without both nobody is offered any. */
    VAPID_PUBLIC_KEY: v.optional(v.string()),
    VAPID_PRIVATE_KEY: v.optional(v.string()),
  },
})

app.use(auth)

// Google sends people back to <CONVEX_SITE_URL>/oauth/google/callback.
app.use(authGoogle, {
  httpPrefix: '/oauth/google',
  env: {
    CLIENT_ID: app.env.AUTH_GOOGLE_CLIENT_ID,
    CLIENT_SECRET: app.env.AUTH_GOOGLE_CLIENT_SECRET,
  },
})

export default app
