import { useTranslation } from 'react-i18next'
import type { Part, Paces } from '../../../convex/model/endurance'
import { EffortBlocks, EffortLegend } from '../../components/EffortBlocks'
import { EnduranceFact, LevelName } from '../../components/EnduranceFacts'
import { Runner } from '../../components/Runner'
import { formatPace, formatPulse, formatTime, headlineOf, partName } from '../../lib/endurance'

/** What the coach planned: the blocks, then every part with its numbers. */
export function PlannedCard({ parts, paces = {} }: { parts: Part[]; paces?: Paces }) {
  const { t } = useTranslation()
  return (
    <section className="flex min-w-0 flex-col gap-4 slab bg-card-c p-4 md:p-5">
      <h2 className="flex items-center gap-3 text-xl font-extrabold md:text-2xl">
        <Runner className="size-7 flex-none" />
        {headlineOf(parts, t)}
      </h2>
      <EffortBlocks parts={parts} className="h-32 md:h-48" />
      <EffortLegend />
      <ol className="flex flex-col gap-2">
        {parts.map((part, index) => {
          const { role, level, seconds, pulse, intervals } = part
          const pace = role === 'main' ? paces[level] : undefined
          const more = [
            pace !== undefined && t('endurance.paceAbout', { pace: formatPace(pace) }),
            intervals && intervals.count > 1 && t(`endurance.thenRest.${intervals.rest}`, { time: formatTime(intervals.restSeconds) }),
          ].filter(Boolean)
          return (
            <li key={index} className="flex flex-col gap-x-4 gap-y-0.5 border-2 border-ink bg-white/70 px-4 py-2.5 md:flex-row md:items-center">
              <strong className="md:w-28 md:flex-none md:text-lg">
                {intervals ? t('endurance.times', { number: intervals.count }) : partName(part, t)}
              </strong>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-lg">
                  <EnduranceFact what="time">{formatTime(seconds)}</EnduranceFact>
                  <LevelName level={level} />
                  {pulse && <EnduranceFact what="pulse">{formatPulse(pulse, t)}</EnduranceFact>}
                </p>
                {more.length > 0 && <p>{more.join(' ')}</p>}
              </div>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
