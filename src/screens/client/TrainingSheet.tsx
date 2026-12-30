import { useMutation, useQuery } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { plannedSeconds } from '../../../convex/model/endurance'
import { MAX_NAME } from '../../../convex/model/trainings'
import { Barbell } from '../../components/Barbell'
import { Button } from '../../components/Button'
import { EffortBlocks } from '../../components/EffortBlocks'
import { EnduranceFact } from '../../components/EnduranceFacts'
import { Field } from '../../components/Field'
import { Options } from '../../components/Options'
import { Runner } from '../../components/Runner'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import { currentLanguage } from '../../i18n'
import { formatPastDay } from '../../lib/dates'
import { formatPulse, formatTime, headlineOf, mainPulse } from '../../lib/endurance'
import { endurancePath, goTo } from '../../lib/path'
import { useSaving } from '../../lib/useSaving'
import { useToday } from '../../lib/useToday'
import { useWhileHere } from '../../lib/useWhileHere'
import type { PlanView } from '../../lib/plan'
import type { Training } from '../../lib/progress'
import { NameSheet } from '../NameSheet'

/** Changes the name of a strength training, or removes it. */
export function TrainingSheet({
  training,
  onClose,
}: {
  training: Training
  onClose: () => void
}) {
  const { t } = useTranslation()
  const rename = useMutation(api.trainings.rename)
  const remove = useMutation(api.trainings.remove)

  return (
    <NameSheet
      title={training.name}
      label={t('client.trainingName')}
      initial={training.name}
      onSave={(name) => rename({ id: training.id, name })}
      onClose={onClose}
      remove={{
        label: t('client.removeTraining'),
        warning: t('client.removeTrainingWarning'),
        onRemove: () => remove({ id: training.id }),
      }}
    />
  )
}

/**
 * Asks for the kind and the name of a new training. A strength training is added at once, and gets its
 * exercises on its card. For endurance a form opens, filled in from the client's last one or empty.
 */
export function NewTrainingSheet({ plan, onAdded, onClose }: { plan: PlanView; onAdded?: (id: Id<'trainings'>) => void; onClose: () => void }) {
  const { t } = useTranslation()
  const create = useMutation(api.trainings.create)
  const [kind, setKind] = useState<'strength' | 'endurance'>('strength')
  const [from, setFrom] = useState<'copy' | 'empty'>('copy')
  // Undefined until something is typed: until then a copy brings its own name.
  const [typed, setTyped] = useState<string>()
  const last = useQuery(api.endurance.last, { plan: plan.of })
  const now = useToday()
  const isEndurance = kind === 'endurance'
  const copied = isEndurance && from === 'copy' ? last : null
  const name = typed ?? copied?.name ?? ''
  const pulse = copied && mainPulse(copied.parts)
  const close = useWhileHere(onClose)
  const added = useWhileHere((id: Id<'trainings'>) => onAdded?.(id))
  const { save, state } = useSaving(async () => {
    const id = await create({ plan: plan.of, name, step: plan.shown })
    added(id)
    close()
  })

  return (
    <Sheet title={t('client.newTraining')} keepOpen onClose={onClose}>
      <form
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          if (isEndurance) goTo(endurancePath(plan.of, { step: plan.shown, name: name.trim(), isCopy: !!copied }))
          else void save()
        }}
      >
        <Options
          label={t('endurance.kind')}
          isBig
          options={[
            { value: 'strength', label: t('endurance.kinds.strength'), mark: <Barbell className="size-6 flex-none" /> },
            { value: 'endurance', label: t('endurance.kinds.endurance'), mark: <Runner className="size-6 flex-none" /> },
          ]}
          value={kind}
          onChange={setKind}
        />
        <Field
          label={t('client.trainingName')}
          value={name}
          onChange={(event) => setTyped(event.target.value)}
          required
          pattern=".*\S.*"
          maxLength={MAX_NAME}
          // What would be typed meanwhile would be lost; `disabled` would lose the focus.
          readOnly={state === 'saving'}
          data-autofocus
        />
        {isEndurance && last && (
          <Options
            label={t('endurance.startFrom')}
            look="bg-quiet"
            options={(['copy', 'empty'] as const).map((value) => ({ value, label: t(`endurance.from.${value}`) }))}
            value={from}
            onChange={setFrom}
          />
        )}
        {copied && (
          <div className="flex flex-col gap-3 border-2 border-ink bg-quiet p-4 md:text-lg">
            <p>
              <strong>{headlineOf(copied.parts, t)}</strong>
              {copied.date && `, ${formatPastDay(copied.date, now, currentLanguage())}`}
            </p>
            <EffortBlocks parts={copied.parts} className="h-20" />
            <p className="flex flex-wrap gap-x-4 gap-y-1">
              <EnduranceFact what="time">{formatTime(plannedSeconds(copied.parts))}</EnduranceFact>
              {pulse && <EnduranceFact what="pulse">{formatPulse(pulse, t)}</EnduranceFact>}
            </p>
          </div>
        )}
        {isEndurance ? (
          <div className="flex flex-wrap gap-3">
            {/* Until it is known whether there is one to copy. */}
            <Button type="submit" disabled={last === undefined}>
              {t('endurance.next')}
            </Button>
            <Button look="quiet" onClick={onClose}>
              {t('client.cancel')}
            </Button>
          </div>
        ) : (
          <SaveButtons state={state} onCancel={onClose} />
        )}
      </form>
    </Sheet>
  )
}
