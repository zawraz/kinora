import { useQuery } from 'convex/react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { clientPath, goTo } from '../lib/path'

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
      {clients && clients.length > 0 && (
        <ul className="grid gap-3 md:grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] md:gap-4">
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
      )}
    </main>
  )
}
