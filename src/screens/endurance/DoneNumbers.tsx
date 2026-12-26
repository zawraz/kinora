import { Pencil } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { effortsOf, paceOf, paceOfDone, type Done } from '../../../convex/model/endurance'
import { EnduranceFact } from '../../components/EnduranceFacts'
import { currentLanguage } from '../../i18n'
import { formatDistance, formatPace, formatTime, partName } from '../../lib/endurance'
import { ENDURANCE_ICONS } from '../../lib/quantityIcons'

/** The numbers of a whole training, as far as they are known. */
export function Totals({ done }: { done: Done }) {
  const { t } = useTranslation()
  const { meters, seconds, pulse, parts, planned } = done
  const pace = paceOfDone(done)
  // Only with the timer are the rests known.
  const hasRests = effortsOf(planned).some(({ rest }) => rest)
  const rows = [
    { what: 'distance' as const, label: t('endurance.totals.distance'), value: meters && formatDistance(meters, currentLanguage()) },
    { what: 'time' as const, label: t(hasRests ? 'endurance.totals.timeWithRests' : 'endurance.totals.time'), value: seconds && formatTime(seconds) },
    {
      what: 'pace' as const,
      label: t(parts && hasRests ? 'endurance.totals.paceWithoutRests' : 'endurance.totals.pace'),
      value: pace !== null && formatPace(pace),
    },
    { what: 'pulse' as const, label: t('endurance.totals.pulse'), value: pulse && t('endurance.bpm', { number: pulse }) },
  ].filter(({ value }) => value)
  if (rows.length === 0) return <p className="text-lg">{t('endurance.noNumbers')}</p>
  return (
    <dl className="flex flex-col gap-2">
      {rows.map(({ what, label, value }) => {
        const Icon = ENDURANCE_ICONS[what]
        return (
          <div key={what} className="flex min-h-14 items-center gap-3 bg-panel px-4 py-2 max-[24rem]:gap-2 max-[24rem]:px-2.5">
            <Icon aria-hidden className="size-6 flex-none" />
            <dt className="min-w-0 flex-1 leading-snug">{label}</dt>
            <dd className="flex-none text-xl font-extrabold max-[24rem]:text-lg">{value}</dd>
          </div>
        )
      })}
    </dl>
  )
}

/** Every part done with the timer, its rests left out. With `onChange` each opens to be corrected. */
export function EachPart({ done: { planned, parts = [] }, onChange }: { done: Done; onChange?: (place: number) => void }) {
  const { t } = useTranslation()
  return (
    <ol className="flex flex-col gap-2">
      {effortsOf(planned).map((effort, place) => {
        const part = parts[place]
        if (!part) return null
        const pace = paceOf(part)
        const name = effort.interval ? t('endurance.intervalNumber', { number: effort.interval.number }) : partName(effort, t)
        const numbers = (
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <strong className="md:text-lg">{name}</strong>
            <span className="flex flex-wrap items-center gap-x-4 gap-y-0.5">
              <EnduranceFact what="time">{formatTime(part.seconds)}</EnduranceFact>
              {part.meters !== undefined && (
                <EnduranceFact what="distance">{formatDistance(part.meters, currentLanguage(), true)}</EnduranceFact>
              )}
              {pace !== null && <EnduranceFact what="pace">{formatPace(pace)}</EnduranceFact>}
              {part.pulse !== undefined && <EnduranceFact what="pulse">{t('endurance.bpm', { number: part.pulse })}</EnduranceFact>}
            </span>
          </span>
        )
        return (
          <li key={place} className="bg-quiet">
            {onChange ? (
              <button
                type="button"
                onClick={() => onChange(place)}
                className="flex w-full cursor-pointer items-center gap-3 px-4 py-2 text-left focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action"
              >
                {numbers}
                <Pencil role="img" aria-label={t('endurance.change')} className="size-5 flex-none" />
              </button>
            ) : (
              <span className="flex px-4 py-2">{numbers}</span>
            )}
          </li>
        )
      })}
    </ol>
  )
}
