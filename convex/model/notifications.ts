import { v, type Infer } from 'convex/values'
import { internal } from '../_generated/api'
import type { Id } from '../_generated/dataModel'
import type { MutationCtx, QueryCtx } from '../_generated/server'

/** The languages of the app, as in `src/i18n`. */
export const vLanguage = v.union(v.literal('pl'), v.literal('en'))
export type Language = Infer<typeof vLanguage>

/** What a notification can be about. Another kind needs its texts below and a call of `notify`. */
export const vNotification = v.union(v.literal('review'), v.literal('reply'), v.literal('plan'), v.literal('report'), v.literal('noteSoon'), v.literal('noteDue'))
export type NotificationKind = Infer<typeof vNotification>

/**
 * What a phone or computer shows. It may be on a locked screen, so there are no names, results or
 * anything that was written: that is in the app.
 */
export const NOTIFICATIONS: Record<NotificationKind, Record<Language, { title: string; body: string }>> = {
  review: {
    pl: { title: 'Trening sprawdzony przez trenera', body: 'Otwórz i zobacz, co dalej.' },
    en: { title: 'Your coach reviewed your training', body: 'Open it to see what’s next.' },
  },
  reply: {
    pl: { title: 'Trener odpowiedział na komentarz', body: 'Otwórz i przeczytaj odpowiedź.' },
    en: { title: 'Your coach answered your comment', body: 'Open it to read the answer.' },
  },
  plan: {
    pl: { title: 'Plan zmieniony przez trenera', body: 'Otwórz i zobacz, co nowego.' },
    en: { title: 'Your coach changed your plan', body: 'Open it to see what’s new.' },
  },
  report: {
    pl: { title: 'Raport tygodniowy czeka', body: 'Możesz go wysłać do środy.' },
    en: { title: 'Your weekly report is waiting', body: 'You can send it until Wednesday.' },
  },
  noteSoon: {
    pl: { title: 'Jutro mija termin notatki', body: 'Otwórz i zobacz, co jest do zrobienia.' },
    en: { title: 'A note is due tomorrow', body: 'Open it to see what to do.' },
  },
  noteDue: {
    pl: { title: 'Mija termin notatki', body: 'Otwórz i zobacz, co jest do zrobienia.' },
    en: { title: 'A note is due now', body: 'Open it to see what to do.' },
  },
}

/** More than anybody has; turning them on at one more forgets the oldest. */
export const MAX_DEVICES = 10

/** The services browsers get their notifications from: Chrome and most others, Firefox, Safari, and Edge on Windows. */
const PUSH_SERVICES = ['fcm.googleapis.com', 'push.services.mozilla.com', 'push.apple.com', 'notify.windows.com']

/** Whether an address that a browser says it has is one of theirs. The server sends to no others. */
export function isPushAddress(endpoint: string): boolean {
  if (endpoint.length > 2000 || !URL.canParse(endpoint)) return false
  const { protocol, hostname, port, username } = new URL(endpoint)
  if (protocol !== 'https:' || port !== '' || username !== '') return false
  return PUSH_SERVICES.some((service) => hostname === service || hostname.endsWith(`.${service}`))
}

/** The phones and computers where someone has notifications on, the first ones first. */
export const devicesOf = (ctx: QueryCtx, userId: Id<'users'>) =>
  ctx.db.query('pushDevices').withIndex('by_userId', (q) => q.eq('userId', userId))

/**
 * Tells someone, on each device where they turned that on, or only on `deviceId`. `path` is the screen
 * that a tap opens.
 */
export async function notify(
  ctx: MutationCtx,
  userId: Id<'users'>,
  kind: NotificationKind,
  path: string,
  deviceId?: Id<'pushDevices'>,
): Promise<void> {
  if ((await devicesOf(ctx, userId).first()) === null) return
  // Only once everything this change did is saved, and not at all if it fails.
  await ctx.scheduler.runAfter(0, internal.push.send, { userId, kind, path, deviceId })
}
