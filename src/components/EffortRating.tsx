import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { currentLanguage } from '../i18n'
import { formatRating, formatTarget, hasEffort, RATINGS, targetIn, useEffortScale } from '../lib/effort'
import type { Exercise } from '../lib/progress'

/**
 * Asks how hard a set was, in the coach's scale and with their target. Answering is optional: the
 * chosen button takes the answer back. The form gets it as reps left in `name`, empty without one,
 * also where nothing is asked, so that an earlier answer stays.
 */
export function EffortRating({
  name,
  exercise,
  start,
}: {
  name: string
  exercise: Pick<Exercise, 'measure' | 'rir'>
  /** The set's rating so far, when it is being corrected. */
  start?: number
}) {
  const { t } = useTranslation()
  const id = useId()
  const scale = useEffortScale()
  const language = currentLanguage()
  const [rir, setRir] = useState(start)
  const target = targetIn(exercise, scale)
  const input = <input type="hidden" name={name} value={rir ?? ''} />
  if (!hasEffort(exercise.measure, scale)) return input

  return (
    <div
      role="group"
      aria-labelledby={`${id}-name`}
      aria-describedby={target && `${id}-target`}
      className="flex flex-col gap-1.5 pt-2 md:pt-5 short:gap-1 short:md:pt-3 tiny:pt-1 tight:gap-0.5 tight:max-md:pt-1 tight:md:pt-2"
    >
      {input}
      <p className="flex items-baseline justify-between gap-3 leading-6 md:text-lg md:leading-7 short:leading-5 tight:leading-4.5 tight:md:leading-6">
        <span>
          <span id={`${id}-name`} className="font-semibold md:text-xl">
            {t(`effort.names.${scale}`)}
          </span>
          {/* Given in the other scale, which has numbers in between. */}
          {rir !== undefined && !RATINGS[scale].includes(rir) && (
            <span className="pl-2">{t('effort.now', { rating: formatRating(rir, scale, language) })}</span>
          )}
        </span>
        {target && (
          <span id={`${id}-target`} className="flex-none text-sm md:text-lg">
            {t('effort.coach', { target: formatTarget(target, scale, language) })}
          </span>
        )}
      </p>
      <div className="flex gap-1.5 md:gap-2">
        {RATINGS[scale].map((each) => (
          <button
            key={each}
            type="button"
            aria-pressed={each === rir}
            onClick={() => setRir(each === rir ? undefined : each)}
            className="min-h-11 min-w-0 flex-1 cursor-pointer border-2 border-ink bg-white font-bold focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action aria-pressed:bg-signal md:min-h-14 md:text-xl short:md:min-h-11 tiny:min-h-9 tight:min-h-9 tight:md:min-h-10"
          >
            {formatRating(each, scale, language)}
          </button>
        ))}
      </div>
    </div>
  )
}
