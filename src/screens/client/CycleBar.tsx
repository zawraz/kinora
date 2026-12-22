import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { isPrepared, lengthOf, type PlanView } from '../../lib/plan'
import { CycleSheet } from './CycleSheet'

/** The mesocycles of a plan; all of it at once without any. */
const partsOf = ({ cycle, steps }: PlanView) =>
  cycle.kind === 'simple'
    ? [{ name: '', keys: steps.map(({ key }) => key) }]
    : cycle.mesocycles.map(({ name, microcycles }) => ({ name, keys: microcycles.map(({ key }) => key) }))

/** A plan's cycle, one mark for each step, and how far the client is. The coach changes the cycle here. */
export function CycleBar({ plan, isCompact = false }: { plan: PlanView; isCompact?: boolean }) {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)
  const { cycle, steps, current, viewer } = plan
  const place = steps.findIndex(({ key }) => key === current)

  return (
    <section aria-label={t('cycle.title')} className={`flex items-center gap-4 ${isCompact ? '' : 'slab bg-panel p-4 md:p-5'}`}>
      <div className={`flex min-w-0 flex-1 flex-col ${isCompact ? 'gap-1.5' : 'gap-3'}`}>
        <p className={isCompact ? 'font-bold' : 'text-lg font-bold md:text-xl'}>
          {isPrepared(plan)
            ? lengthOf(cycle, t)
            : current === null
              ? t('cycle.over')
              : t(cycle.kind === 'simple' ? 'cycle.round' : 'cycle.week', { number: place + 1, all: steps.length })}
        </p>
        <div aria-hidden className="flex gap-3">
          {partsOf(plan).map(({ name, keys }, index) => (
            <div key={index} className="flex min-w-0 flex-col gap-1" style={{ flex: keys.length }}>
              <div className="flex gap-0.5 md:gap-1">
                {steps
                  .filter(({ key }) => keys.includes(key))
                  .map(({ key, finishedOn }) => (
                    <span
                      key={key}
                      className={`h-3 min-w-0 flex-1 border-2 border-ink ${finishedOn ? 'bg-action' : key === current ? 'bg-map-2' : 'bg-white'}`}
                    />
                  ))}
              </div>
              {name && <span className="hidden truncate md:block">{name}</span>}
            </div>
          ))}
        </div>
      </div>
      {viewer === 'coach' && (
        <button
          type="button"
          aria-label={t('cycle.change')}
          onClick={() => setIsOpen(true)}
          className="flex size-12 flex-none cursor-pointer items-center justify-center rounded-2xl border-2 border-ink bg-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action"
        >
          <Pencil aria-hidden className="size-5" />
        </button>
      )}
      {isOpen && <CycleSheet plan={plan} onClose={() => setIsOpen(false)} />}
    </section>
  )
}
