import { useQuery } from 'convex/react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { ClientCards } from './ClientCards'

/** Where a coach lands: their clients. What to do next is in the navigation beside it. */
export function Home() {
  const { t } = useTranslation()
  const clients = useQuery(api.coachings.clients)

  return (
    <main className="mx-auto flex w-full max-w-[100rem] flex-1 flex-col gap-6 p-6 md:gap-8 md:px-12 min-[150rem]:max-w-[132rem]">
      {/* The navigation already says where this is; screen readers still need a heading. */}
      <h1 className="sr-only">{t('home.clients')}</h1>
      {clients?.length === 0 && (
        <p className="rounded-3xl bg-card-a p-6 text-lg md:p-10 md:text-2xl">{t('home.noClients')}</p>
      )}
      {clients && clients.length > 0 && <ClientCards clients={clients} />}
    </main>
  )
}
