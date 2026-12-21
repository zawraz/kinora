import { useAuthActions } from '@convex-dev/auth/react'
import { useQuery } from 'convex/react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import type { Role } from '../../convex/model/roles'
import { Button } from '../components/Button'
import { RoleSwitch } from '../components/RoleSwitch'

/** Where a signed-in user lands. The coach's board and the client's deck will take its place. */
export function Home({ name, role, isAdmin }: { name: string | null; role: Role; isAdmin: boolean }) {
  const { t } = useTranslation()
  const { signOut } = useAuthActions()
  const plan = useQuery(api.billing.current)

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 md:max-w-5xl md:gap-8 p-6 md:justify-center">
      {isAdmin && <RoleSwitch role={role} />}
      <h1 className="text-4xl leading-tight md:text-5xl lg:text-6xl font-extrabold tracking-tight">
        {name ? t('home.greeting', { name }) : t('home.greetingNoName')}
      </h1>
      <section className={`rounded-3xl p-6 text-lg md:p-10 md:text-2xl ${role === 'coach' ? 'bg-card-a' : 'bg-card-b'}`}>
        {t(`home.${role}`)}
      </section>
      <section className="flex flex-wrap items-center justify-between gap-4">
        {plan && (
          <p className="md:text-xl">
            {t('billing.yourPlan')}: <strong>{t(`billing.plans.${plan.id}`)}</strong>
          </p>
        )}
        <Button look="quiet" onClick={() => void signOut()}>
          {t('home.signOut')}
        </Button>
      </section>
    </main>
  )
}
