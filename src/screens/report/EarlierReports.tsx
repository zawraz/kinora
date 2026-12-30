import { useQuery } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { openWeek, type AnswerName } from '../../../convex/model/reports'
import { AreaConnecting, AreaHeader } from '../../components/Area'
import { Button } from '../../components/Button'
import { FoldingBlock } from '../../components/FoldingBlock'
import { Page } from '../../components/Page'
import { currentLanguage } from '../../i18n'
import { formatWeek } from '../../lib/dates'
import { goTo, REPORT } from '../../lib/path'
import { answerText, type Report } from '../../lib/report'
import { REPORT_ICONS } from '../../lib/reportIcons'
import { useToday } from '../../lib/useToday'
import { AnswerBlocks } from './AnswerBlocks'
import { AnswerGraph } from './AnswerGraph'

/** The report of the week, and all of a client's own reports: one graph for each answer, then what they wrote. Nothing is compared here. */
export function EarlierReports({ clientId }: { clientId: Id<'users'> }) {
  const { t } = useTranslation()
  const page = useQuery(api.reports.ofClient, { clientId })
  const [open, setOpen] = useState<AnswerName | null>(null)
  if (!page) return <AreaConnecting page="report" />
  const { reports } = page
  const last = reports.at(-1)

  return (
    // As wide as the report it is opened from.
    <Page className="min-[150rem]:max-w-[100rem]!">
      <AreaHeader page="report" />
      <ThisWeek />
      <p className="text-lg">{t(last ? 'report.howToRead' : 'report.none')}</p>
      {last && (
        <AnswerBlocks>
          {(name) => (
            <FoldingBlock
              key={name}
              icon={REPORT_ICONS[name]}
              title={t(`report.names.${name}`)}
              summary={answerText(name, last.answers, t, currentLanguage())}
              isOpen={open === name}
              onToggle={() => setOpen(open === name ? null : name)}
            >
              <AnswerGraph name={name} reports={reports} />
            </FoldingBlock>
          )}
        </AnswerBlocks>
      )}
      <Comments reports={reports} />
    </Page>
  )
}

/** The report of the week, to send, or to change for as long as it can be. Only with a coach to read it. */
function ThisWeek() {
  const { t } = useTranslation()
  const week = openWeek(useToday())
  const coach = useQuery(api.coachings.coach)
  const mine = useQuery(api.reports.mine, week === null ? 'skip' : { weekStart: week })
  if (week === null || !mine || !coach) return null
  const isDue = mine.report === null
  return (
    <section className={`flex flex-wrap items-center justify-between gap-4 slab p-4 md:p-5 ${isDue ? 'bg-signal' : 'bg-card-a'}`}>
      <div>
        <h2 className="text-xl font-extrabold md:text-2xl">{t(isDue ? 'report.isDue' : 'report.isSent')}</h2>
        <p className="text-lg">{formatWeek(week, currentLanguage())}</p>
      </div>
      <Button look={isDue ? 'dark' : 'quiet'} className="max-md:w-full" onClick={() => goTo(REPORT)}>
        {t(isDue ? 'report.fillIn' : 'report.change')}
      </Button>
    </section>
  )
}

/** How many weeks with comments come at a time. */
const AT_ONCE = 3

/** What the client wrote, week by week, the newest first. */
function Comments({ reports }: { reports: Report[] }) {
  const { t } = useTranslation()
  const [shown, setShown] = useState(AT_ONCE)
  const weeks = reports.filter(({ remark, digestionDetails }) => remark ?? digestionDetails).reverse()
  if (weeks.length === 0) return null
  const left = weeks.length - shown

  return (
    <section className="flex max-w-3xl flex-col gap-4">
      <h2 className="text-2xl font-bold md:text-3xl">{t('report.comments')}</h2>
      <ul className="flex flex-col gap-3">
        {weeks.slice(0, shown).map(({ weekStart, remark, digestionDetails }) => (
          <li key={weekStart} className="flex flex-col gap-1 bg-quiet px-4 py-3">
            <strong>{formatWeek(weekStart, currentLanguage())}</strong>
            {remark && <p className="text-lg whitespace-pre-wrap wrap-anywhere">{remark}</p>}
            {digestionDetails && <p className="text-lg wrap-anywhere">{t('report.digestionWas', { text: digestionDetails })}</p>}
          </li>
        ))}
      </ul>
      {left > 0 && (
        <Button look="quiet" className="md:self-start" onClick={() => setShown(weeks.length)}>
          {t('comments.moreLeft', { number: left })}
        </Button>
      )}
    </section>
  )
}
