import { useQuery } from 'convex/react'
import { Settings as SettingsIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { goTo, HOME, SETTINGS, usePath } from '../lib/path'
import { UploadStatus } from './UploadStatus'
import { UserMenu } from './UserMenu'
import { Wordmark } from './Wordmark'

const FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action'

/**
 * Stays at the top of every screen while the page scrolls under it: the app's name, drawn as its
 * logo, leads home, the user's button to the settings. Its height is `--spacing-header`, which the
 * page leaves free.
 */
export function Header({ online }: { online: boolean }) {
  const { t } = useTranslation()

  return (
    <header className="fixed top-0 right-0 left-(--pane) z-30 flex h-header items-center justify-between gap-4 border-b-3 border-ink bg-concrete px-6 md:px-12">
      <button
        type="button"
        onClick={() => goTo(HOME)}
        className={`min-h-11 cursor-pointer ${FOCUS}`}
      >
        <Wordmark />
        <span className="sr-only">{t('appTitle')}</span>
      </button>
      {online ? <Account /> : <SettingsButton />}
    </header>
  )
}

/** The user's menu; the settings alone when nobody is signed in or the server hasn't answered. */
function Account() {
  const me = useQuery(api.users.me)
  return me ? (
    <div className="flex min-w-0 items-center gap-3">
      {me.role === 'client' && <UploadStatus />}
      <UserMenu firstName={me.firstName} picture={me.picture} />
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
