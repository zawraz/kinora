import { useTranslation } from 'react-i18next'
import { addDays } from '../../../convex/model/dates'
import type { AnswerName } from '../../../convex/model/reports'
import { TrendChart } from '../../components/TrendChart'
import { currentLanguage } from '../../i18n'
import { formatDay } from '../../lib/dates'
import { answerText, trendOf, type Report } from '../../lib/report'

/** Up to so many weeks a screen reader gets every answer of the graph; past it, the first and the last. */
const MAX_READ = 8

/** One answer in these reports, oldest first, between the days the first and the last one were sent. */
export function AnswerGraph({ name, reports }: { name: AnswerName; reports: Report[] }) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const [first, last] = [reports[0], reports.at(-1)]
  if (!first || !last) return null
  const [from, to] = [formatDay(first.sentOn, language), formatDay(last.sentOn, language)]
  const textOf = (report: Report) => answerText(name, report.answers, t, language)

  const weeks: string[] = []
  for (let week = first.weekStart; week <= last.weekStart && weeks.length <= MAX_READ; week = addDays(week, 7)) weeks.push(week)
  const said = { name: t(`report.names.${name}`), from, to }
  const label =
    weeks.length <= MAX_READ
      ? t('report.graph', {
          ...said,
          answers: weeks
            .map((week) => reports.find(({ weekStart }) => weekStart === week))
            .map((report) => (report ? textOf(report) : t('report.noReport')))
            .join(', '),
        })
      : t('report.graphOfMany', { ...said, first: textOf(first), last: textOf(last) })

  return <TrendChart label={label} {...trendOf(name, reports, t, language)} every={7} from={from} to={to} />
}
