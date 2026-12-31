import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { effortsOf, MAX_METERS, type Done, type EffortDone, type Paces } from '../../../convex/model/endurance'
import type { LevelTests } from '../../../convex/model/tests'
import { Alert } from '../../components/Alert'
import { Moving } from '../../components/Moving'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import { effortName, isTooFar, sameEffort, type EnduranceDone } from '../../lib/endurance'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'
import type { Numbers } from '../../lib/useDoneDraft'
import { DoneRulers, PartRulers } from './DoneRulers'

/** Corrects what was entered: about one part done with the timer, or, without a `place`, about the whole training. */
export function NumbersSheet({
  done,
  place,
  last,
  paces,
  tests,
  onSave,
  onClose,
}: {
  done: Done
  place?: number
  last: EnduranceDone | null
  paces?: Paces
  tests?: LevelTests
  onSave: (done: Done) => Promise<unknown>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const effort = place === undefined ? undefined : effortsOf(done.planned)[place]
  const part = place === undefined ? undefined : done.parts?.[place]
  const [numbers, setNumbers] = useState<Numbers & Partial<EffortDone>>(part ?? done)
  const close = useWhileHere(onClose)
  const { save, state, problem, forget } = useSaving(async () => {
    const { meters, seconds, pulse } = numbers
    await onSave(
      part
        ? { ...done, parts: done.parts!.map((each, index) => (index === place ? { ...part, meters, pulse } : each)) }
        : { planned: done.planned, meters, seconds, pulse },
    )
    close()
  }, (error) => (isTooFar(error) ? t('endurance.tooFar', { km: MAX_METERS / 1000 }) : null))
  const change = (fields: Numbers) => {
    setNumbers((before) => ({ ...before, ...fields }))
    forget()
  }
  return (
    <Sheet title={effort ? effortName(effort, t) : t('endurance.howItWent')} keepOpen onClose={onClose}>
      <Moving
        as="form"
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        {/* What would be changed while it is being saved would be lost once it is. */}
        <div inert={state === 'saving'} className={`grid gap-4 md:gap-6 ${effort ? 'md:grid-cols-2' : 'md:grid-cols-3'}`}>
          {effort ? (
            <PartRulers effort={effort} start={part ?? {}} last={sameEffort(last, done.planned, place!)} paces={paces} tests={tests} onChange={change} />
          ) : (
            <DoneRulers planned={done.planned} start={done} last={last} paces={paces} tests={tests} onChange={change} />
          )}
        </div>
        {problem && <Alert>{problem}</Alert>}
        <SaveButtons state={state} />
      </Moving>
    </Sheet>
  )
}
