import { useAuthActions } from '@convex-dev/auth/react'
import { useQuery } from 'convex/react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import type { Role } from '../../convex/model/roles'
import { Button } from '../components/Button'
import { RoleSwitch } from '../components/RoleSwitch'
import { Title } from '../components/Title'
import { goTo, INVITE } from '../lib/path'

const CARD = 'rounded-3xl p-6 text-lg md:p-10 md:text-2xl'

/** Where a signed-in user lands. The coach's board and the client's deck will take its place. */
export function Home({ name, role, isAdmin }: { name: string | null; role: Role; isAdmin: boolean }) {
  const { t } = useTranslation()
  const { signOut } = useAuthActions()
  const plan = useQuery(api.billing.current)

  return (
    <main className="mx-auto flex min-h-dvh max-w-3xl flex-col gap-6 md:max-w-5xl md:gap-8 p-6 md:justify-center">
      {isAdmin && <RoleSwitch role={role} />}
      <Title>{name ? t('home.greeting', { name }) : t('home.greetingNoName')}</Title>
      {role === 'coach' ? <Clients /> : <Coach />}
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

/** The coach's clients, and the way to invite more. */
function Clients() {
  const { t } = useTranslation()
  const clients = useQuery(api.coachings.clients)
  if (!clients) return null

  return (
    <section className="flex flex-col gap-4">
      {clients.length === 0 ? (
        <p className={`${CARD} bg-card-a`}>{t('home.noClients')}</p>
      ) : (
        <>
          <h2 className="text-2xl font-bold md:text-3xl">{t('home.clients')}</h2>
          <ul className="grid gap-3 md:grid-cols-3 md:gap-4">
            {clients.map((client) => (
              <li
                key={client.id}
                className="rounded-3xl bg-card-a p-5 text-xl font-bold wrap-anywhere md:min-h-36 md:p-6 md:text-2xl"
              >
                {client.name ?? t('home.noName')}
              </li>
            ))}
          </ul>
        </>
      )}
      <Button look="action" className="md:self-start" onClick={() => goTo(INVITE)}>
        {t('home.invite')}
      </Button>
    </section>
  )
}

/** The client's coach, or how to get one. */
function Coach() {
  const { t } = useTranslation()
  const coach = useQuery(api.coachings.coach)
  if (coach === undefined) return null

  return (
    <section className={`${CARD} flex flex-col gap-2 bg-card-b`}>
      {coach ? (
        <>
          <p>{t('home.client')}</p>
          <p>
            {t('home.yourCoach')}: <strong>{coach.name ?? t('home.noName')}</strong>
          </p>
        </>
      ) : (
        <p>{t('home.noCoach')}</p>
      )}
    </section>
  )
}
