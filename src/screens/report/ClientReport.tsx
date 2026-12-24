import { useQuery } from 'convex/react'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, CircleAlert, History, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { addDays } from '../../../convex/model/dates'
import { ANSWER_NAMES, changesOf, type AnswerName } from '../../../convex/model/reports'
import { Badge } from '../../components/Badge'
import { Button } from '../../components/Button'
import { FoldingBlock } from '../../components/FoldingBlock'
import { Message } from '../../components/Message'
import { currentLanguage } from '../../i18n'
import { formatMoment, formatWeek } from '../../lib/dates'
import { goBack } from '../../lib/path'
import { answerText, type Report } from '../../lib/report'
import { REPORT_ICONS } from '../../lib/reportIcons'
import { ClientHeader } from '../client/ClientHeader'
import { AnswerBlocks } from './AnswerBlocks'
import { AnswerGraph } from './AnswerGraph'

/** How many weeks a graph shows, up to the one being read. */
const WEEKS_SHOWN = 8

/** A client's weekly reports for their coach, one week at a time, the newest first. */
export function ClientReport({ clientId }: { clientId: string }) {
  const { t } = useTranslation()
  const page = useQuery(api.reports.ofClient, { clientId })
  // Until the coach picks a week, it is the newest one, also when a newer report arrives.
  const [chosen, setChosen] = useState<string | null>(null)
  // Kept from week to week, to follow one answer.
  const [open, setOpen] = useState<AnswerName | null>(null)

  if (page === undefined) return <Message>{t('backend.connecting')}</Message>
  if (page === null) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 p-6 text-lg md:max-w-xl md:text-2xl">
        <p>{t('client.notFound')}</p>
        <Button look="quiet" onClick={goBack}>
          {t('client.back')}
        </Button>
      </main>
    )
  }
  const { reports } = page
  const name = page.name ?? t('home.noName')
  const [first, last] = [reports[0], reports.at(-1)]
  const week = chosen ?? last?.weekStart

  return (
    <main className="mx-auto flex w-full max-w-[100rem] flex-1 flex-col gap-6 p-6 md:gap-8 md:px-12 min-[150rem]:max-w-[132rem]">
      <ClientHeader name={t('report.title')} text={name} onBack={goBack} />
      {first && last && week ? (
        <>
          <div className="flex items-center gap-2 md:max-w-md">
            <WeekButton
              icon={ChevronLeft}
              label={t('report.weekBefore')}
              disabled={week <= first.weekStart}
              onClick={() => setChosen(addDays(week, -7))}
            />
            <strong aria-live="polite" className="min-w-0 flex-1 px-2 text-center text-lg md:text-xl">
              {formatWeek(week, currentLanguage())}
            </strong>
            <WeekButton
              icon={ChevronRight}
              label={t('report.weekAfter')}
              disabled={week >= last.weekStart}
              onClick={() => setChosen(addDays(week, 7))}
            />
          </div>
          <Week week={week} reports={reports} clientName={name} open={open} onOpen={setOpen} />
        </>
      ) : (
        <p className="text-lg">{t('report.none')}</p>
      )}
    </main>
  )
}

function WeekButton({
  icon: Icon,
  label,
  disabled,
  onClick,
}: {
  icon: LucideIcon
  label: string
  disabled: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-12 flex-none items-center justify-center border-2 border-ink bg-white enabled:cursor-pointer disabled:opacity-40 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action"
    >
      <Icon aria-hidden className="size-5" />
    </button>
  )
}

/** The report of one week beside the one before it, what got worse at the top. */
function Week({
  week,
  reports,
  clientName,
  open,
  onOpen,
}: {
  week: string
  reports: Report[]
  clientName: string
  open: AnswerName | null
  onOpen: (name: AnswerName | null) => void
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const reportOf = (start: string) => reports.find(({ weekStart }) => weekStart === start)
  const report = reportOf(week)
  if (!report) return <p className="text-lg">{t('report.noneThisWeek')}</p>

  const before = reportOf(addDays(week, -7))
  const changes = before ? changesOf(report.answers, before.answers) : {}
  const worse = ANSWER_NAMES.filter((name) => changes[name] === 'worse')
  const from = addDays(week, -7 * (WEEKS_SHOWN - 1))
  const shown = reports.filter(({ weekStart }) => weekStart >= from && weekStart <= week)

  return (
    <>
      {worse.length > 0 && (
        <p className="flex items-center gap-3 border-3 border-ink bg-signal p-4 text-lg md:text-xl">
          <CircleAlert aria-hidden className="size-6 flex-none" />
          <span>
            <strong>{t('report.areWorse', { count: worse.length })}</strong>{' '}
            {t('report.thanBefore', {
              answers: new Intl.ListFormat(language === 'en' ? 'en-GB' : language).format(
                worse.map((name) => t(`report.names.${name}`).toLocaleLowerCase(language)),
              ),
            })}
          </span>
        </p>
      )}
      <p className="text-lg">{t('report.howToRead')}</p>
      <AnswerBlocks>
        {(name) => {
          const change = changes[name]
          const text = answerText(name, report.answers, t, language)
          return (
            <FoldingBlock
              key={name}
              icon={REPORT_ICONS[name]}
              title={t(`report.names.${name}`)}
              // An open block has the answer below, in large.
              summary={open === name ? undefined : text}
              badge={
                change && (
                  <Badge
                    icon={change === 'worse' ? ArrowDown : ArrowUp}
                    word={t(`report.${change}`)}
                    isDark={change === 'worse'}
                  />
                )
              }
              isUrgent={change === 'worse'}
              isOpen={open === name}
              onToggle={() => onOpen(open === name ? null : name)}
            >
              <strong className="text-3xl leading-tight font-extrabold wrap-anywhere">{text}</strong>
              {before && (
                <span className="relative flex items-center gap-1.5 text-lg">
                  <History aria-hidden className="size-5 flex-none" />
                  <span>
                    <span className="sr-only">{t('report.before')} </span>
                    {answerText(name, before.answers, t, language)}
                  </span>
                </span>
              )}
              {name === 'digestion' && report.digestionDetails && (
                <span className="text-lg wrap-anywhere">{t('report.quoted', { text: report.digestionDetails })}</span>
              )}
              <AnswerGraph name={name} reports={shown} />
            </FoldingBlock>
          )
        }}
      </AnswerBlocks>
      {report.remark && (
        <section className="flex max-w-3xl flex-col gap-4">
          <h2 className="text-2xl font-bold md:text-3xl">{t('report.aboutWeek')}</h2>
          <div className="flex flex-col gap-1 bg-quiet px-4 py-3">
            <p className="flex flex-wrap items-baseline gap-x-3">
              <strong className="wrap-anywhere">{clientName}</strong>
              <time dateTime={new Date(report.sentAt).toISOString()} className="text-sm">
                {formatMoment(report.sentAt, language)}
              </time>
            </p>
            <p className="text-lg whitespace-pre-wrap wrap-anywhere">{report.remark}</p>
          </div>
        </section>
      )}
    </>
  )
}
