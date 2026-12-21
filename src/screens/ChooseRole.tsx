import { useMutation } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import type { Role } from '../../convex/model/roles'

const CARDS: readonly { role: Role; color: string }[] = [
  { role: 'coach', color: 'bg-card-a' },
  { role: 'client', color: 'bg-card-b' },
]

/** The first screen after the first sign-in. The app moves on by itself once the role is saved. */
export function ChooseRole() {
  const { t } = useTranslation()
  const chooseRole = useMutation(api.users.chooseRole)
  const [state, setState] = useState<'idle' | 'saving' | 'failed'>('idle')

  const choose = async (role: Role) => {
    setState('saving')
    try {
      await chooseRole({ role })
    } catch (error) {
      console.error('Saving the role failed:', error)
      setState('failed')
    }
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center gap-6 md:max-w-5xl md:gap-8 p-6">
      <h1 className="text-4xl leading-tight md:text-5xl lg:text-6xl font-extrabold tracking-tight">{t('chooseRole.title')}</h1>
      <div className="grid gap-4 md:grid-cols-2">
        {CARDS.map(({ role, color }) => (
          <button
            key={role}
            type="button"
            disabled={state === 'saving'}
            onClick={() => void choose(role)}
            className={`flex min-h-44 cursor-pointer flex-col justify-end gap-2 rounded-3xl p-6 text-left focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action disabled:opacity-60 md:min-h-96 md:p-8 ${color}`}
          >
            <span className="text-3xl font-extrabold md:text-4xl tracking-tight">{t(`chooseRole.${role}.title`)}</span>
            <span className="text-lg md:text-2xl">{t(`chooseRole.${role}.text`)}</span>
          </button>
        ))}
      </div>
      <p className="md:text-xl">{t('chooseRole.permanent')}</p>
      {state === 'failed' && (
        <p role="alert" className="rounded-2xl bg-card-warmup p-4 md:text-xl">
          {t('chooseRole.failed')}
        </p>
      )}
    </main>
  )
}
