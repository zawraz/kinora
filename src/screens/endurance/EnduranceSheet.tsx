import { useMutation } from 'convex/react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Part } from '../../../convex/model/endurance'
import { Moving } from '../../components/Moving'
import { RemoveInSheet } from '../../components/RemoveInSheet'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import { sameLastTime, type PartDraft } from '../../lib/partDrafts'
import { keepDraft } from '../../lib/path'
import type { KeptEndurance, PlanView } from '../../lib/plan'
import type { Training } from '../../lib/progress'
import { useUnsaved } from '../../lib/unsaved'
import { usePartDrafts } from '../../lib/usePartDrafts'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'
import { ShapeChoice } from './EnduranceForm'
import { PartFields } from './PartFields'
import { TestHint } from './TestHint'

/** The coach's form for the endurance in a strength training, which is one part. */
export function EnduranceSheet({
  plan,
  training: { id, endurance },
  kept,
  onClose,
}: {
  plan: PlanView
  training: Training
  /** What was filled in here before the client's tests were opened from it. */
  kept?: PartDraft[]
  onClose: () => void
}) {
  const { t } = useTranslation()
  const update = useMutation(api.endurance.update)
  const close = useWhileHere(onClose)
  const { save, state, forget } = useSaving(async (parts: Part[] | null) => {
    await update({ id, parts })
    close()
  })
  const parts = usePartDrafts(endurance?.parts, kept, forget)
  const { drafts, main } = parts
  useUnsaved(parts.isChanged)

  return (
    <Sheet title={t('endurance.short')} keepOpen onClose={onClose}>
      <Moving
        as="form"
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          const ready = parts.finish()
          if (ready) void save(ready)
        }}
      >
        {/* What would be changed while it is being saved would be lost once it is. */}
        <Moving inert={state === 'saving'} className="flex min-w-0 flex-col gap-5">
          <ShapeChoice isIntervals={main.isIntervals} onChange={parts.setShape} />
          <PartFields
            draft={main}
            last={sameLastTime(drafts, main, endurance?.last?.planned)}
            isUnfinished={parts.isUnfinished}
            tests={plan.tests}
            onChange={(fields) => parts.change(main.key, fields)}
          />
          <TestHint
            plan={plan}
            level={main.level}
            onLeave={() => keepDraft({ trainingId: id, step: plan.shown, drafts } satisfies KeptEndurance)}
          />
        </Moving>
        <SaveButtons state={state} />
      </Moving>
      {endurance && (
        <RemoveInSheet
          label={t('endurance.removeSection')}
          warning={t('endurance.removeSectionWarning')}
          onRemove={() => update({ id, parts: null }).then(close)}
        />
      )}
    </Sheet>
  )
}
