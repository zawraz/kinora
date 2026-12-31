import { useTranslation } from 'react-i18next'
import type { Role } from '../../convex/model/roles'
import { Alert } from '../components/Alert'
import { Moving } from '../components/Moving'
import { Title } from '../components/Title'
import { useChooseRole } from '../lib/useChooseRole'

const CARDS: readonly { role: Role; color: string }[] = [
  { role: 'coach', color: 'bg-card-a' },
  { role: 'client', color: 'bg-card-b' },
]

/** The first screen after the first sign-in. */
export function ChooseRole({ isAdmin }: { isAdmin: boolean }) {
  const { t } = useTranslation()
  const { choose, state } = useChooseRole()

  return (
    <Moving as="main" className="mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 md:max-w-5xl md:gap-8 p-6">
      <Title>{t('chooseRole.title')}</Title>
      <div className="grid gap-4 md:grid-cols-2">
        {CARDS.map(({ role, color }) => (
          <button
            key={role}
            type="button"
            disabled={state === 'saving'}
            onClick={() => void choose(role)}
            className={`flex min-h-44 cursor-pointer flex-col justify-end gap-2 slab p-6 text-left focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action disabled:opacity-60 md:min-h-96 md:p-8 ${color}`}
          >
            <span className="text-3xl font-extrabold md:text-4xl tracking-tight">{t(`chooseRole.${role}.title`)}</span>
            <span className="text-lg md:text-2xl">{t(`chooseRole.${role}.text`)}</span>
          </button>
        ))}
      </div>
      {!isAdmin && <p className="md:text-xl">{t('chooseRole.permanent')}</p>}
      {state === 'failed' && <Alert>{t('chooseRole.failed')}</Alert>}
    </Moving>
  )
}
