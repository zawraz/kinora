import { useAuthActions } from '@convex-dev/auth/react'
import { ChevronDown, LogOut, Settings, UserPlus, UserRound } from 'lucide-react'
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { goTo, HOME, INVITE, SETTINGS, usePath } from '../lib/path'
import { endNotifications } from '../lib/notifications'
import { forgetDrafts } from '../lib/unsaved'
import { discardUploads, useUploads } from '../lib/uploads'
import { ARMED_TO_READ, useArmed } from '../lib/armed'
import { Moving } from './Moving'
import { TimeLeft } from './TimeLeft'
import { YourPlan } from './YourPlan'

const ITEM =
  'flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-xl px-4 text-left text-lg font-semibold hover:bg-quiet focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-action md:min-h-14 md:text-xl'
const ICON = 'size-5 flex-none md:size-6'

/** The signed-in user in the header, by their first name. It opens a menu with their billing plan, a coach's invitation, the settings and signing out. */
export function UserMenu({ firstName, picture, isCoach }: { firstName: string | null; picture: string | null; isCoach: boolean }) {
  const { t } = useTranslation()
  const { signOut } = useAuthActions()
  const path = usePath()
  const menuId = useId()
  const planId = useId()
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const menu = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    menu.current?.querySelector<HTMLElement>('[role=menuitem]')?.focus()
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', closeOutside)
    return () => document.removeEventListener('pointerdown', closeOutside)
  }, [open])

  const close = () => {
    button.current?.focus()
    setOpen(false)
  }

  const choose = (path: string) => {
    close()
    goTo(path)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    // Tab goes on from the button, as if the menu had not been there.
    if (event.key === 'Tab') return close()
    const items = [...menu.current!.querySelectorAll<HTMLElement>('[role=menuitem]')]
    const current = items.indexOf(document.activeElement as HTMLElement)
    const next = {
      ArrowDown: (current + 1) % items.length,
      ArrowUp: (current - 1 + items.length) % items.length,
      Home: 0,
      End: items.length - 1,
    }[event.key]
    if (next !== undefined) items[next].focus()
    else if (event.key === 'Escape') close()
    else return
    event.preventDefault()
  }

  return (
    <Moving ref={root} className="relative min-w-0">
      <button
        ref={button}
        type="button"
        aria-label={firstName ? `${t('userMenu.label')}: ${firstName}` : t('userMenu.label')}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(!open)}
        className="flex h-11 max-w-full cursor-pointer items-center gap-2 rounded-2xl bg-quiet px-1 text-lg font-semibold focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-action"
      >
        <Avatar name={firstName} picture={picture} />
        {firstName && <span className="max-w-64 truncate max-[23rem]:hidden">{firstName}</span>}
        <ChevronDown aria-hidden className="mr-1 size-5 flex-none" />
      </button>
      {open && (
        <div
          ref={menu}
          id={menuId}
          role="menu"
          aria-label={t('userMenu.label')}
          aria-describedby={planId}
          onKeyDown={onKeyDown}
          className="absolute top-full right-0 z-40 mt-2 w-max max-w-[calc(100vw-3rem)] min-w-full slab rounded-2xl bg-white p-2"
        >
          <YourPlan id={planId} />
          {isCoach && (
            <button
              type="button"
              role="menuitem"
              tabIndex={-1}
              aria-current={path === INVITE ? 'page' : undefined}
              onClick={() => choose(INVITE)}
              className={ITEM}
            >
              <UserPlus aria-hidden className={ICON} />
              {t('home.invite')}
            </button>
          )}
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            aria-current={path === SETTINGS ? 'page' : undefined}
            onClick={() => choose(SETTINGS)}
            className={ITEM}
          >
            <Settings aria-hidden className={ICON} />
            {t('settings.title')}
          </button>
          <div role="separator" className="mx-2 my-2 border-t border-grid" />
          <SignOut
            onSignOut={() => {
              close()
              discardUploads()
              // While the server still knows who this is.
              endNotifications({ isSigningOut: true })
              // Only then are the screens gone that they are for.
              void Promise.resolve(signOut()).then(forgetDrafts)
              // The settings are open to everyone; without this, nothing there would seem to change.
              if (path === SETTINGS) goTo(HOME)
            }}
          />
        </div>
      )}
    </Moving>
  )
}

/** Signs out; only on a second press while a video of an exercise would be lost by it, which it then says. */
function SignOut({ onSignOut }: { onSignOut: () => void }) {
  const { t } = useTranslation()
  const uploads = useUploads()
  const { isArmed, press, onKeyDown, time } = useArmed(onSignOut, ARMED_TO_READ)
  const warningId = useId()
  const isWarning = isArmed && uploads.length > 0
  return (
    <>
      <button
        type="button"
        role="menuitem"
        tabIndex={-1}
        aria-describedby={isWarning ? warningId : undefined}
        onKeyDown={onKeyDown}
        onClick={uploads.length > 0 ? press : onSignOut}
        className={`relative overflow-hidden ${ITEM}`}
      >
        <LogOut aria-hidden className={ICON} />
        {t('userMenu.signOut')}
        {isWarning && <TimeLeft time={time} />}
      </button>
      {/* Below the button, which stays where it is, and no wider than the menu. */}
      <Moving id={warningId} aria-live="polite" className="w-0 min-w-full">
        {isWarning && (
          <p className="px-4 pt-2 pb-1">
            {t(uploads.some(({ state }) => state === 'sending') ? 'recordings.lost.sending' : 'recordings.lost.unsent')}
          </p>
        )}
      </Moving>
    </>
  )
}

/** The Google account's picture; without one, or when it doesn't load, the name's first letter. */
function Avatar({ name, picture }: { name: string | null; picture: string | null }) {
  const [broken, setBroken] = useState<string | null>(null)
  const shape = 'size-9 flex-none rounded-xl'

  if (picture && picture !== broken)
    return (
      // Google refuses some of its pictures to pages that say where they are.
      <img src={picture} alt="" referrerPolicy="no-referrer" onError={() => setBroken(picture)} className={`${shape} object-cover`} />
    )

  const [initial] = name?.trim() ?? ''
  return (
    <span aria-hidden className={`${shape} flex items-center justify-center bg-action font-bold text-white`}>
      {initial?.toLocaleUpperCase() ?? <UserRound className={ICON} />}
    </span>
  )
}
