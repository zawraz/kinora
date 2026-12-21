import { useSyncExternalStore } from 'react'

const CHANGED = 'kinora:path'

const subscribe = (onChange: () => void) => {
  window.addEventListener('popstate', onChange)
  window.addEventListener(CHANGED, onChange)
  return () => {
    window.removeEventListener('popstate', onChange)
    window.removeEventListener(CHANGED, onChange)
  }
}

/** The address of the current screen; the browser's back button changes it too. */
export const usePath = () => useSyncExternalStore(subscribe, () => window.location.pathname)

/** Opens another screen. `replace` leaves the current one out of the browser's history. */
export function goTo(path: string, { replace = false } = {}): void {
  window.history[replace ? 'replaceState' : 'pushState'](null, '', path)
  window.dispatchEvent(new Event(CHANGED))
}

// Each address besides HOME needs a rewrite to index.html in netlify.toml.
export const HOME = '/'
export const INVITE = '/invite'
const JOIN = '/join/'

/** The link a coach shares, also as a QR code. */
export const invitationLink = (code: string) => `${window.location.origin}${JOIN}${code}`

/** The code in the address of an invitation; null on any other screen. */
export const invitationCode = (path: string) => (path.startsWith(JOIN) && path.slice(JOIN.length)) || null
