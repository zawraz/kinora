import { useMutation, useQuery } from 'convex/react'
import { UserPlus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { today, weekStart } from '../lib/dates'
import { goTo, planPath } from '../lib/path'
import { ClientCards, SpanSwitch, type Span } from './ClientCards'
import { NameSheet } from './NameSheet'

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
      {clients && clients.length > 0 && <SpanSwitch span={span} onChange={setSpan} />}
      {clients && <ClientCards clients={clients} span={span} last={<AddClient />} />}
    </main>
  )
}

/** Starts a plan for someone who hasn't joined yet. It waits among the templates until the coach gives it to them. */
function AddClient() {
  const { t } = useTranslation()
  const create = useMutation(api.programs.createTemplate)
  const [isNaming, setIsNaming] = useState(false)
  return (
    <>
      <button
        type="button"
        onClick={() => setIsNaming(true)}
        className="flex size-full min-h-36 cursor-pointer flex-col justify-center gap-2 rounded-3xl border-2 border-dashed border-ink/50 p-5 text-left focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action"
      >
        <span className="flex items-center gap-3 text-xl font-bold md:text-2xl">
          <UserPlus aria-hidden className="size-6 flex-none" />
          {t('home.addClient')}
        </span>
        <span className="text-lg">{t('home.addClientHint')}</span>
      </button>
      {isNaming && (
        <NameSheet
          title={t('plans.new')}
          text={t('home.addClientText')}
          label={t('plans.name')}
          onSave={async (name) => goTo(planPath(await create({ name })))}
          onClose={() => setIsNaming(false)}
        />
      )}
    </>
  )
}
