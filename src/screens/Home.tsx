import { useQuery } from 'convex/react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { Button } from '../components/Button'
import { Title } from '../components/Title'
import { YourPlan } from '../components/YourPlan'
import { clientPath, goTo, INVITE } from '../lib/path'

/** Where a coach lands. Their board will take its place. */
export function Home({ name }: { name: string | null }) {
  const { t } = useTranslation()

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 md:max-w-5xl md:gap-8 p-6 md:justify-center">
      <Title>{name ? t('home.greeting', { name }) : t('home.greetingNoName')}</Title>
      <Clients />
      <YourPlan />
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
        <p className="rounded-3xl bg-card-a p-6 text-lg md:p-10 md:text-2xl">{t('home.noClients')}</p>
      ) : (
        <>
          <h2 className="text-2xl font-bold md:text-3xl">{t('home.clients')}</h2>
          <ul className="grid gap-3 md:grid-cols-3 md:gap-4">
            {clients.map((client) => (
              <li key={client.id}>
                <button
                  type="button"
                  onClick={() => goTo(clientPath(client.id))}
                  className="flex min-h-16 w-full cursor-pointer items-start rounded-3xl bg-card-a p-5 text-left text-xl font-bold wrap-anywhere focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action md:min-h-36 md:p-6 md:text-2xl"
                >
                  {client.name ?? t('home.noName')}
                </button>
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
