import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { mesocycleOf } from '../../../convex/model/cycles'
import { Button } from '../../components/Button'
import type { PlanView } from '../../lib/plan'
import { INPUT } from '../../components/classes'

const ARROW =
  'flex size-12 flex-none cursor-pointer items-center justify-center rounded-2xl bg-quiet focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action disabled:cursor-default disabled:opacity-40'

/** Goes through the weeks of a periodized plan, whose trainings differ from one to the next. */
export function StepPicker({ plan, onShow }: { plan: PlanView; onShow: (step: string) => void }) {
  const { t } = useTranslation()
  const { cycle, steps, shown, current, viewer } = plan
  if (cycle.kind !== 'periodized') return null
  const place = steps.findIndex(({ key }) => key === shown)
  const previous = steps[place - 1]
  const next = steps[place + 1]
  const mesocycle = mesocycleOf(cycle, shown)
  const isLighter = mesocycle?.microcycles.find(({ key }) => key === shown)?.isLighter
  const empty = steps.flatMap(({ finishedOn, trainings }, index) => (finishedOn || trainings > 0 ? [] : index + 1))
  const numberOf = (step: string) => steps.findIndex(({ key }) => key === step) + 1

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={t('cycle.previousWeek')}
          disabled={!previous}
          onClick={() => previous && onShow(previous.key)}
          className={ARROW}
        >
          <ChevronLeft aria-hidden className="size-6" />
        </button>
        <select
          aria-label={t('cycle.shownWeek')}
          value={shown}
          onChange={(event) => onShow(event.target.value)}
          className={`${INPUT} min-w-0 flex-1 cursor-pointer font-bold md:max-w-md`}
        >
          {cycle.mesocycles.map(({ name, microcycles }, index) => (
            <optgroup key={index} label={name}>
              {microcycles.map(({ key, isLighter }) => (
                <option key={key} value={key}>
                  {[
                    t('cycle.weekNumber', { number: numberOf(key) }),
                    key === current && t('cycle.now'),
                    isLighter && t('cycle.lighter'),
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
        <button
          type="button"
          aria-label={t('cycle.nextWeek')}
          disabled={!next}
          onClick={() => next && onShow(next.key)}
          className={ARROW}
        >
          <ChevronRight aria-hidden className="size-6" />
        </button>
      </div>
      {mesocycle && (
        <p className="max-w-3xl px-1 text-lg wrap-anywhere">
          <strong>{mesocycle.name}</strong>
          {mesocycle.goal && `: ${mesocycle.goal}`}
          {isLighter && <span className="block">{t('cycle.lighterHint')}</span>}
        </p>
      )}
      {viewer === 'coach' && empty.length > 0 && (
        <p className="px-1 text-lg">{t('cycle.emptyWeeks', { weeks: empty.join(', ') })}</p>
      )}
      {current !== null && current !== shown && (
        <Button look="quiet" className="self-start" onClick={() => onShow(current)}>
          {t('cycle.toCurrentWeek')}
        </Button>
      )}
    </div>
  )
}
