import { useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import type { Role } from '../../../convex/model/roles'
import { changeSince } from '../../../convex/model/tests'
import { Button } from '../../components/Button'
import { ChangeBadge } from '../../components/ChangeBadge'
import { LevelMark } from '../../components/EnduranceFacts'
import { Message } from '../../components/Message'
import { NumberRow, NumberRows } from '../../components/NumberRows'
import { Page, PageHeader } from '../../components/Page'
import { Fact } from '../../components/Quantity'
import { Said } from '../../components/Said'
import { currentLanguage } from '../../i18n'
import { formatPastDay } from '../../lib/dates'
import { goBack } from '../../lib/path'
import { TEST_ICONS } from '../../lib/quantityIcons'
import { builtInTests, changeText, quantityName, resultFacts, type Test } from '../../lib/tests'
import { useToday } from '../../lib/useToday'
import { ClientHeader } from '../client/ClientHeader'
import { ClientNotFound } from '../client/ClientNotFound'
import { EarlierResults } from './EarlierResults'
import { NewResult } from './NewResult'

type Latest = FunctionReturnType<typeof api.tests.latest>[number]

/** A client's tests for their coach, who can enter results too. */
export function ClientTests({ clientId }: { clientId: string }) {
  const { t } = useTranslation()
  const about = useQuery(api.weights.about, { clientId })
  if (about === undefined) return <Message>{t('backend.connecting')}</Message>
  if (about === null) return <ClientNotFound onBack={goBack} />
  return (
    <Page>
      <ClientHeader name={t('tests.title')} text={about.name ?? t('home.noName')} onBack={goBack} />
      <Cards clientId={about.id} viewer="coach" />
    </Page>
  )
}

/** The client's own. */
export function Tests({ clientId }: { clientId: Id<'users'> }) {
  const { t } = useTranslation()
  return (
    <Page>
      <PageHeader title={t('tests.title')} />
      <Cards clientId={clientId} viewer="client" />
    </Page>
  )
}

/** A card for each test with its latest result, then what the results say about each level. */
function Cards({ clientId, viewer }: { clientId: Id<'users'>; viewer: Role }) {
  const { t } = useTranslation()
  const latest = useQuery(api.tests.latest, { clientId })
  const [opened, setOpened] = useState<{ id: string; sheet: 'new' | 'earlier' } | null>(null)
  const [said, setSaid] = useState('')
  if (latest === undefined) return <p role="status">{t('backend.connecting')}</p>
  const tests = builtInTests(t)
  const resultsOf = (test: Test) => latest.find((each) => each.test === test.id)
  const open = tests.find(({ id }) => id === opened?.id)
  const close = () => setOpened(null)

  return (
    <>
      <Said text={said} />
      <div className="grid gap-4 md:grid-cols-2">
        {tests.map((test) => (
          <TestCard key={test.id} test={test} results={resultsOf(test)} onOpen={(sheet) => setOpened({ id: test.id, sheet })} />
        ))}
      </div>
      <Levels tests={tests} latest={latest} viewer={viewer} />
      {open && opened?.sheet === 'new' && (
        <NewResult clientId={clientId} test={open} last={resultsOf(open)?.last?.numbers} onSaved={setSaid} onClose={close} />
      )}
      {open && opened?.sheet === 'earlier' && <EarlierResults clientId={clientId} test={open} onClose={close} />}
    </>
  )
}

const CARD_BUTTON = 'min-h-12.5! px-3! flex-auto text-lg! md:text-xl!'

function TestCard({ test, results, onOpen }: { test: Test; results: Latest | undefined; onOpen: (sheet: 'new' | 'earlier') => void }) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const titleId = useId()
  const { last = null, before = null } = results ?? {}
  const change = last && before && changeSince(test, last.numbers, before.numbers)
  return (
    <section aria-labelledby={titleId} className="flex min-w-0 flex-col gap-4 slab bg-card-a p-4 md:p-5">
      <h2 id={titleId} className="text-xl font-extrabold wrap-break-word md:text-2xl">
        {test.name}
      </h2>
      <p>{test.how}</p>
      {last ? (
        <>
          {/* At the bottom, so that they line up with those of the card beside it. */}
          <NumberRows className="mt-auto">
            {resultFacts(test, last.numbers, t, language).map(({ what, text }) => (
              <NumberRow key={what} icon={TEST_ICONS[what]} label={quantityName(test, what, t)} value={text} />
            ))}
          </NumberRows>
          <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
            {formatPastDay(last.date, now, language)}{' '}
            {change && (
              <>
                {change.is !== 'same' && <ChangeBadge change={change.is} isWritten />}{' '}
                <span className="font-semibold">{changeText(test, change, t, language)}</span>
              </>
            )}
          </p>
        </>
      ) : (
        <p className="mt-auto">{t('tests.none')}</p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button className={CARD_BUTTON} onClick={() => onOpen('new')}>
          {t('tests.newResult')}
        </Button>
        {last && (
          <Button look="quiet" className={CARD_BUTTON} onClick={() => onOpen('earlier')}>
            {t('tests.earlier')}
          </Button>
        )}
      </div>
    </section>
  )
}

/** The pulse and the pace or speed of each level, as its latest test measured them. A level without one is left out. */
function Levels({ tests, latest, viewer }: { tests: Test[]; latest: Latest[]; viewer: Role }) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const known = tests.flatMap((test) => {
    const last = latest.find((each) => each.test === test.id)?.last
    // How far it was says nothing about a training.
    return last ? [{ test, facts: resultFacts(test, last.numbers, t, language).filter(({ what }) => what !== 'distance') }] : []
  })
  if (known.length === 0) return null
  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="text-2xl font-extrabold md:text-3xl">{t('tests.levels')}</h2>
        <p className="text-lg">{t(viewer === 'coach' ? 'tests.levelsCoach' : 'tests.levelsClient')}</p>
      </div>
      <ul className="grid gap-2 md:grid-cols-3 md:gap-3">
        {known.map(({ test, facts }) => (
          <li key={test.id} className="flex items-center gap-4 bg-quiet px-4 py-3">
            <LevelMark level={test.level} isBig />
            <span className="flex min-w-0 flex-col">
              <strong className="font-semibold">{t(`endurance.levels.${test.level}`)}</strong>{' '}
              <span className="flex flex-wrap gap-x-4 text-lg font-semibold">
                {facts.map(({ what, text }) => (
                  <Fact key={what} icon={TEST_ICONS[what]} label={`${t(`tests.quantities.${what}`)}:`}>
                    {text}
                  </Fact>
                ))}
              </span>{' '}
              {t(`tests.builtIn.${test.id}.from`)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
