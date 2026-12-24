import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { REPORT_TOPICS, type AnswerName } from '../../../convex/model/reports'

/** The answers of a report by topic, a block for each: two beside each other on a computer. */
export function AnswerBlocks({ children }: { children: (name: AnswerName) => ReactNode }) {
  const { t } = useTranslation()
  return (
    <div className="flex flex-col gap-8">
      {REPORT_TOPICS.map(({ topic, answers }) => (
        <section key={topic} className="flex min-w-0 flex-col gap-4">
          <h2 className="text-2xl font-bold md:text-3xl">{t(`report.topics.${topic}`)}</h2>
          <ul className="grid items-start gap-3 md:gap-5 lg:grid-cols-2">{answers.map((name) => children(name))}</ul>
        </section>
      ))}
    </div>
  )
}
