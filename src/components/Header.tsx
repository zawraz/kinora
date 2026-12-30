import { useQuery } from 'convex/react'
import { ChevronLeft, House, Settings as SettingsIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { useHeaderBack } from '../lib/headerBack'
import { goTo, HOME, invitationCode, SETTINGS, usePath } from '../lib/path'
import { ClientHeaderNav } from './ClientNav'
import { UploadStatus } from './UploadStatus'
import { UserMenu } from './UserMenu'
import { Wordmark } from './Wordmark'

const FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action'

/** A button in place of the logo. */
const SQUARE = `flex h-11 flex-none cursor-pointer items-center border-3 border-ink bg-white ${FOCUS}`

/**
 * Stays at the top of every screen while the page scrolls under it: the app's name, drawn as its
 * logo, leads home, the user's button to the settings. On a phone, a screen deeper in the app has
 * "Back" and a small "Home" in place of the logo. Its height is `--spacing-header`, which the page
 * leaves free.
 */
export function Header({ online }: { online: boolean }) {
  const { t } = useTranslation()
  const back = useHeaderBack()

  return (
    // Without its last pixel on a phone, the buttons stand on whole pixels, and the arrow of "Back" level with its text.
    <header className="fixed top-0 right-0 left-(--pane) z-30 flex h-header items-center justify-between gap-4 border-b-3 border-ink bg-concrete px-6 max-md:pb-px md:px-12">
      {back && (
        <div className="flex flex-none gap-2 md:hidden">
          <button type="button" onClick={() => back.current()} className={`${SQUARE} gap-1.5 pr-4 pl-2 text-lg font-bold`}>
            {/* As tall as the capital letter beside it, so that both stand on one line. */}
            <ChevronLeft aria-hidden className="size-5 flex-none" strokeWidth={3.25} />
            <span className="whitespace-nowrap">{t('client.back')}</span>
          </button>
          <button type="button" aria-label={t('nav.home')} onClick={() => goTo(HOME)} className={`${SQUARE} w-11 justify-center`}>
            <House aria-hidden className="size-5.5" strokeWidth={2.5} />
          </button>
        </div>
      )}
      <button type="button" onClick={() => goTo(HOME)} className={`min-h-11 cursor-pointer ${back ? 'max-md:hidden' : ''} ${FOCUS}`}>
        <Wordmark />
        <span className="sr-only">{t('appTitle')}</span>
      </button>
      {online && <OwnPlaces />}
      {online ? <Account /> : <SettingsButton />}
    </header>
  )
}

/** A client's places, which a coach has in the pane. Not beside an invitation, which they may still accept or not. */
function OwnPlaces() {
  const isJoining = invitationCode(usePath()) !== null
  return useQuery(api.users.me)?.role === 'client' && !isJoining ? <ClientHeaderNav /> : null
}

/** The user's menu; the settings alone when nobody is signed in or the server hasn't answered. */
function Account() {
  const me = useQuery(api.users.me)
  return me ? (
    <div className="flex min-w-0 items-center gap-3">
      {me.role === 'client' && <UploadStatus />}
      <UserMenu firstName={me.firstName} picture={me.picture} isCoach={me.role === 'coach'} />
    </div>
  ) : (
    <SettingsButton />
  )
}

function SettingsButton() {
  const { t } = useTranslation()
  const path = usePath()

  return (
    <button
      type="button"
      aria-label={t('settings.title')}
      aria-current={path === SETTINGS ? 'page' : undefined}
      onClick={() => goTo(SETTINGS)}
      className={`flex size-11 cursor-pointer items-center justify-center rounded-2xl bg-quiet aria-[current]:bg-ink aria-[current]:text-white ${FOCUS}`}
    >
      <SettingsIcon aria-hidden className="size-6" />
    </button>
  )
}
