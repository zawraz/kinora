import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from '../../components/Alert'
import { Remove } from '../../components/Remove'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'
import { DateField } from './DateField'

/**
 * The form for correcting an entry of a client's measurements, which can also be deleted there: the
 * day, then what was measured (`children`). When the entry changes or is deleted elsewhere meanwhile,
 * it says so.
 */
export function EntrySheet({
  title,
  date,
  latest,
  onDate,
  takenNote,
  refusal = null,
  changedNote,
  isGone,
  goneNote,
  problemOf,
  onSave,
  onRemove,
  onClose,
  children,
}: {
  title: string
  date: string
  /** The last day that can be chosen, when it is after today: the entry's own. */
  latest: string
  onDate: (date: string) => void
  /** That another entry has the day already, so this one can't move there; said as soon as it is chosen. */
  takenNote: string | null
  /** Why it can't be saved as it is, said only when that is tried. */
  refusal?: string | null
  /** What the entry has been changed to elsewhere since the form was opened. */
  changedNote: string | null
  /** Whether it is deleted by now, which is said unless it was done here. */
  isGone: boolean
  /** What is then said, when it isn't just this entry that is gone. */
  goneNote?: string
  /** What is wrong when trying again won't help; null for any other error. */
  problemOf: (error: unknown) => string | null
  onSave: () => Promise<unknown>
  /** Gets whether there was still something to delete. */
  onRemove: () => Promise<boolean>
  onClose: () => void
  children: ReactNode
}) {
  const { t } = useTranslation()
  /** Whether it was tried to save it although it can't be. */
  const [isRefused, setIsRefused] = useState(false)
  /** From the second tap on; the answer may come after the entry is gone. */
  const [isRemoving, setIsRemoving] = useState(false)
  const close = useWhileHere(onClose)
  const { save, state, problem, forget } = useSaving(async () => {
    await onSave()
    close()
  }, problemOf)
  const isGoneElsewhere = isGone && !isRemoving
  const failure = isGoneElsewhere ? (goneNote ?? t('measurements.gone')) : ((isRefused ? (takenNote ?? refusal) : null) ?? problem)

  return (
    <Sheet title={title} keepOpen onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const canSave = takenNote === null && refusal === null
          setIsRefused(!canSave)
          if (canSave) void save()
        }}
        className="flex flex-col gap-6"
      >
        {/* What would be changed while it is being saved would be lost once it is. */}
        <div inert={state === 'saving'} className="flex min-w-0 flex-col gap-6">
          <DateField
            date={date}
            latest={latest}
            onChange={(day) => {
              onDate(day)
              setIsRefused(false)
              forget()
            }}
            note={failure !== takenNote && takenNote}
            startsHere
          />
          {children}
        </div>
        {/* While it is being saved, the change is the one made here. */}
        {changedNote !== null && state !== 'saving' && !isGoneElsewhere && <Alert>{changedNote}</Alert>}
        {failure && <Alert>{failure}</Alert>}
        <SaveButtons state={state} onCancel={onClose} />
      </form>
      {!isGoneElsewhere && (
        <div className="flex flex-col border-t-2 border-ink pt-6">
          <Remove
            label={t('measurements.remove')}
            warning={t('measurements.removeWarning')}
            onRemove={async () => {
              setIsRemoving(true)
              try {
                if (await onRemove()) return close()
              } catch (error) {
                setIsRemoving(false)
                throw error
              }
              // It was gone already, which is then said.
              setIsRemoving(false)
            }}
          />
        </div>
      )}
    </Sheet>
  )
}
