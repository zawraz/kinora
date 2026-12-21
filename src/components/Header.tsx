import { useQuery } from 'convex/react'
import { Settings as SettingsIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { goTo, HOME, SETTINGS, usePath } from '../lib/path'
import { UserMenu } from './UserMenu'

const FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action'

/** At the top of every screen: the app's name leads home, the user's button to the settings. */
export function Header({ online }: { online: boolean }) {
  const { t } = useTranslation()

  return (
    <header className="flex items-center justify-between gap-4 px-6 py-2 md:px-12 md:py-3">
      <button
        type="button"
        onClick={() => goTo(HOME)}
        className={`min-h-12 cursor-pointer rounded-lg text-2xl font-extrabold md:text-3xl ${FOCUS}`}
      >
        {t('appTitle')}
      </button>
      {online ? <Account /> : <SettingsButton />}
    </header>
  )
}

/** The user's menu; the settings alone when nobody is signed in or the server hasn't answered. */
function Account() {
  const me = useQuery(api.users.me)
  return me ? <UserMenu name={me.name} picture={me.picture} /> : <SettingsButton />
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
      className={`flex size-12 cursor-pointer items-center justify-center rounded-2xl bg-quiet aria-[current]:bg-ink aria-[current]:text-white md:size-14 ${FOCUS}`}
    >
      <SettingsIcon aria-hidden className="size-6 md:size-7" />
    </button>
  )
}
