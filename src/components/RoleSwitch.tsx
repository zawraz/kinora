import { useTranslation } from 'react-i18next'
import { ROLES, type Role } from '../../convex/model/roles'
import { useChooseRole } from '../lib/useChooseRole'

/**
 * Lets an admin move between the coach's and the client's app, for testing. It lies on top of the
 * screen, no taller than the screens' bottom margin, so what is under it looks as it does for
 * everyone else.
 */
export function RoleSwitch({ role }: { role: Role }) {
  const { t } = useTranslation()
  const { choose, state } = useChooseRole()

  return (
    <div className="fixed bottom-(--footer) left-0 z-50 text-xs font-semibold">
      {state === 'failed' && (
        <p role="alert" className="rounded-tr-lg bg-card-warmup px-2 py-1">
          {t('chooseRole.failed')}
        </p>
      )}
      <div role="group" aria-label={t('roleSwitch.label')} className="flex w-fit overflow-hidden rounded-tr-lg bg-quiet">
        {ROLES.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === role}
            disabled={state === 'saving'}
            onClick={() => option !== role && void choose(option)}
            className="h-6 cursor-pointer px-2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-action aria-pressed:bg-ink aria-pressed:text-white"
          >
            {t(`roleSwitch.${option}`)}
          </button>
        ))}
      </div>
    </div>
  )
}
