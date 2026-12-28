import { useMutation } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Part } from '../../../convex/model/endurance'
import { Page, PageHeader } from '../../components/Page'
import { Remove } from '../../components/Remove'
import { Runner } from '../../components/Runner'
import { SaveButtons } from '../../components/SaveButtons'
import { sameLastTime, type PartDraft } from '../../lib/partDrafts'
import { goBackOr, keepDraft } from '../../lib/path'
import { isPrepared, type PlanView } from '../../lib/plan'
import type { Training } from '../../lib/progress'
import { useUnsaved } from '../../lib/unsaved'
import { useKeptDraft } from '../../lib/useKeptDraft'
import { usePartDrafts } from '../../lib/usePartDrafts'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'
import { TrainingCard } from '../client/TrainingCard'
import { OpenSheet, type Open } from '../client/TrainingList'
import { ShapeChoice } from './EnduranceForm'
import { PartFields } from './PartFields'
import { TestHint } from './TestHint'

/** The coach's form for the endurance at the end of a strength training, which is one part. */
export function SectionForm({ plan, training, who, home }: { plan: PlanView; training: Training; who: string; home: string }) {
  const { t } = useTranslation()
  const { id, name, endurance } = training
  const [open, setOpen] = useState<Open | null>(null)
  const update = useMutation(api.endurance.update)
  const leave = useWhileHere(() => goBackOr(home))
  const { save, state, forget } = useSaving(async (parts: Part[] | null) => {
    await update({ id, parts })
    leave()
  })
  const parts = usePartDrafts(endurance?.parts, useKeptDraft<PartDraft[]>() ?? undefined, forget)
  const { drafts, main, filled } = parts
  useUnsaved(parts.isChanged)
  // The card shows what is being set.
  const shown = filled.length > 0 ? { done: null, last: null, ...endurance, parts: filled } : undefined

  return (
    <Page>
      <PageHeader title={name} text={who} backTo={home} />
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-10">
        <div className="min-w-0 flex-1">
          <TrainingCard
            training={{ ...training, endurance: shown }}
            viewer="coach"
            step={null}
            isPrepared={isPrepared(plan)}
            onOpen={setOpen}
          />
        </div>
        <section className="flex min-w-0 flex-col gap-5 slab bg-white p-4 md:p-5 lg:w-88 lg:flex-none">
          <h2 className="flex items-center gap-3 text-xl font-extrabold md:text-2xl">
            <Runner className="size-7 flex-none" />
            {t('endurance.section')}
          </h2>
          <form
            className="flex flex-col gap-5"
            onSubmit={(event) => {
              event.preventDefault()
              const ready = parts.finish()
              if (ready) void save(ready)
            }}
          >
            {/* What would be changed while it is being saved would be lost once it is. */}
            <div inert={state === 'saving'} className="flex min-w-0 flex-col gap-5">
              <ShapeChoice isIntervals={main.isIntervals} onChange={parts.setShape} />
              <PartFields
                draft={main}
                last={sameLastTime(drafts, main, endurance?.last?.planned)}
                isUnfinished={parts.isUnfinished}
                isNarrow
                tests={plan.tests}
                onChange={(fields) => parts.change(main.key, fields)}
              />
              <TestHint plan={plan} level={main.level} onLeave={() => keepDraft(drafts)} />
            </div>
            <SaveButtons state={state} onCancel={() => goBackOr(home)} />
          </form>
          {endurance && (
            <Remove label={t('endurance.removeSection')} warning={t('endurance.removeSectionWarning')} onRemove={() => update({ id, parts: null }).then(leave)} />
          )}
        </section>
      </div>
      {open && <OpenSheet plan={plan} open={open} onClose={() => setOpen((now) => (now === open ? null : now))} />}
    </Page>
  )
}
