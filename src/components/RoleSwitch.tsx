import { useTranslation } from 'react-i18next'
import { ROLES, type Role } from '../../convex/model/roles'
import { useChooseRole } from '../lib/useChooseRole'

/** Lets an admin move between the coach's and the client's app. */
export function RoleSwitch({ role }: { role: Role }) {
  const { t } = useTranslation()
  const { choose, state } = useChooseRole()

  return (
    <div className="flex flex-col gap-3">
      <div role="group" aria-label={t('roleSwitch.label')} className="flex self-start rounded-2xl bg-quiet p-1.5">
        {ROLES.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={option === role}
            disabled={state === 'saving'}
            onClick={() => option !== role && void choose(option)}
            className="min-h-11 cursor-pointer rounded-xl px-5 text-lg font-semibold focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action aria-pressed:bg-ink aria-pressed:text-white md:min-h-13 md:text-xl"
          >
            {t(`roleSwitch.${option}`)}
          </button>
        ))}
      </div>
      {state === 'failed' && (
        <p role="alert" className="rounded-2xl bg-card-warmup p-4 md:text-xl">
          {t('chooseRole.failed')}
        </p>
      )}
    </div>
  )
}
