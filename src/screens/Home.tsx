import { useQuery } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { today, weekStart } from '../lib/dates'
import { ClientCards, SpanSwitch, type Span } from './ClientCards'

/** Where a coach lands: their clients. What to do next is in the navigation beside it. */
export function Home() {
  const { t } = useTranslation()
  const clients = useQuery(api.coachings.board, { weekStart: weekStart(today()) })
  const [span, setSpan] = useState<Span>('cycle')

  return (
    <main className="mx-auto flex w-full max-w-[100rem] flex-1 flex-col gap-6 p-6 md:gap-8 md:px-12 min-[150rem]:max-w-[132rem]">
      {/* The navigation already says where this is; screen readers still need a heading. */}
      <h1 className="sr-only">{t('home.clients')}</h1>
      {clients?.length === 0 && (
        <p className="rounded-3xl bg-card-a p-6 text-lg md:p-10 md:text-2xl">{t('home.noClients')}</p>
      )}
      {clients && clients.length > 0 && (
        <>
          <SpanSwitch span={span} onChange={setSpan} />
          <ClientCards clients={clients} span={span} />
        </>
      )}
    </main>
  )
}
