import { useMutation } from 'convex/react'
import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { MAX_STEPS } from '../../../convex/model/cycles'
import { Field } from '../../components/Field'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import { isPrepared, type PlanView } from '../../lib/plan'
import { useSaving } from '../../lib/useSaving'

/** A plan's cycle, one mark for each step, and how far the client is. The coach changes the cycle here. */
export function CycleBar({ plan }: { plan: PlanView }) {
  const { t } = useTranslation()
  const [isOpen, setIsOpen] = useState(false)
  const { steps, current, viewer } = plan
  const place = steps.findIndex(({ key }) => key === current)

  return (
    <section aria-label={t('cycle.title')} className="flex items-center gap-4 rounded-3xl bg-panel p-4 md:p-5">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        <p className="text-lg font-bold md:text-xl">
          {isPrepared(plan)
            ? t('cycle.rounds', { number: steps.length })
            : current === null
              ? t('cycle.over')
              : t('cycle.round', { number: place + 1, all: steps.length })}
        </p>
        <div aria-hidden className="flex gap-1">
          {steps.map(({ key, finishedOn }) => (
            <span
              key={key}
              className={`h-2.5 min-w-0 flex-1 rounded-full ${finishedOn ? 'bg-action' : key === current ? 'bg-map-2' : 'bg-white'}`}
            />
          ))}
        </div>
      </div>
      {viewer === 'coach' && (
        <button
          type="button"
          aria-label={t('cycle.change')}
          onClick={() => setIsOpen(true)}
          className="flex size-12 flex-none cursor-pointer items-center justify-center rounded-2xl bg-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action"
        >
          <Pencil aria-hidden className="size-5" />
        </button>
      )}
      {isOpen && <CycleSheet plan={plan} onClose={() => setIsOpen(false)} />}
    </section>
  )
}

function CycleSheet({ plan, onClose }: { plan: PlanView; onClose: () => void }) {
  const { t } = useTranslation()
  const { steps, current, trainings, cycle } = plan
  const [repeats, setRepeats] = useState(String(cycle.repeats))
  const setCycle = useMutation(api.programs.setCycle)
  const { save, state } = useSaving(async () => {
    await setCycle({ plan: plan.of, cycle: { kind: 'simple', repeats: Number(repeats) } })
    onClose()
  })
  // What the client has begun can't be taken away.
  const isBegun = trainings.some(({ decision }) => decision)
  const begun = steps.filter(({ key, finishedOn }) => finishedOn || (key === current && isBegun)).length

  return (
    <Sheet title={t('cycle.title')} keepOpen onClose={onClose}>
      <form
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <p className="max-w-3xl text-lg md:text-xl">{t('cycle.simpleText')}</p>
        <Field
          className="max-w-xs"
          label={t('cycle.repeats')}
          type="number"
          inputMode="numeric"
          min={Math.max(1, begun)}
          max={MAX_STEPS}
          step={1}
          required
          autoFocus
          value={repeats}
          onChange={(event) => setRepeats(event.target.value)}
        />
        <SaveButtons state={state} onCancel={onClose} />
      </form>
    </Sheet>
  )
}
