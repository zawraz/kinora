/** Where the browser keeps the coach's review the client last closed. */
const KEY = 'kinora.dismissedReview'

/** The review the client closed last on this device, if any. */
export function dismissedReview(storage: Storage | undefined = globalThis.localStorage): string | null {
  try {
    return storage?.getItem(KEY) ?? null
  } catch {
    return null
  }
}

/** Forgets it, once the client's account is deleted. */
export function forgetDismissedReview(storage: Storage | undefined = globalThis.localStorage): void {
  try {
    storage?.removeItem(KEY)
  } catch {
    // Without storage there is nothing to forget.
  }
}

/** Remembers that the client closed this review, so that only a newer one shows. */
export function dismissReview(id: string, storage: Storage | undefined = globalThis.localStorage): void {
  try {
    storage?.setItem(KEY, id)
  } catch {
    // Without storage the review shows again next time, which is fine.
  }
}
