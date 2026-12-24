import { useMutation, useQuery } from 'convex/react'
import { UserPlus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { Page } from '../components/Page'
import { weekStart } from '../lib/dates'
import { goTo, planPath } from '../lib/path'
import { useKept } from '../lib/useKept'
import { useToday } from '../lib/useToday'
import { ClientCards, SpanSwitch, type Span } from './ClientCards'
import { NameSheet } from './NameSheet'
import { Notebook } from './Notebook'

/** Where a coach lands: their clients, and below them their notebook. What to do next is in the navigation beside it. */
export function Home() {
  const { t } = useTranslation()
  const clients = useKept(useQuery(api.coachings.board, { weekStart: weekStart(useToday()) }))
  const [span, setSpan] = useState<Span>('cycle')

  return (
    <Page>
      {/* The navigation already says where this is; screen readers still need a heading. */}
      <h1 className="sr-only">{t('home.clients')}</h1>
      {clients?.length === 0 && (
        <p className="slab bg-card-a p-6 text-lg md:p-10 md:text-2xl">{t('home.noClients')}</p>
      )}
      {clients && clients.length > 0 && <SpanSwitch span={span} onChange={setSpan} />}
      {clients && <ClientCards clients={clients} span={span} last={<AddClient />} />}
      {clients && <Notebook />}
    </Page>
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
        className="flex size-full min-h-36 cursor-pointer flex-col justify-center gap-2 border-3 border-dashed border-ink p-5 text-left focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action"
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
          onSave={(name) => create({ name })}
          onSaved={(id) => goTo(planPath(id))}
          onClose={() => setIsNaming(false)}
        />
      )}
    </>
  )
}
