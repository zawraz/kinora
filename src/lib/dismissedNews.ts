/** What a coach's news to their client is: remarks from a review, or a plan that was changed and saved. */
export type News = 'review' | 'plan'

/** Where the browser keeps which news of each kind the client last closed. */
const KEYS = { review: 'kinora.dismissedReview', plan: 'kinora.dismissedPlan' } as const satisfies Record<News, string>

/** The news of this kind that the client closed last on this device, if any. */
export function dismissedNews(kind: News, storage: Storage | undefined = globalThis.localStorage): string | null {
  try {
    return storage?.getItem(KEYS[kind]) ?? null
  } catch {
    return null
  }
}

/** Forgets all of it, once the client's account is deleted. */
export function forgetDismissedNews(storage: Storage | undefined = globalThis.localStorage): void {
  try {
    for (const key of Object.values(KEYS)) storage?.removeItem(key)
  } catch {
    // Without storage there is nothing to forget.
  }
}

/** Remembers that the client closed this one, so that only a newer one shows. */
export function dismissNews(kind: News, id: string, storage: Storage | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(KEYS[kind], id)
  } catch {
    // Without storage it shows again next time, which is fine.
  }
}
