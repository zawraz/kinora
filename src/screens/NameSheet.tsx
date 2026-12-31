import { useState } from 'react'
import { MAX_NAME } from '../../convex/model/trainings'
import { Alert } from '../components/Alert'
import { Field } from '../components/Field'
import { Moving } from '../components/Moving'
import { RemoveInSheet } from '../components/RemoveInSheet'
import { SaveButtons } from '../components/SaveButtons'
import { Sheet } from '../components/Sheet'
import { useSaving } from '../lib/useSaving'
import { useWhileHere } from '../lib/useWhileHere'

/** Asks for a name or another short text, and nothing else. What has it can also be deleted there (`remove`). */
export function NameSheet<Saved>({
  title,
  text,
  label,
  initial = '',
  maxLength = MAX_NAME,
  problemOf,
  onSave,
  onSaved,
  onClose,
  remove,
}: {
  title: string
  text?: string
  label: string
  initial?: string
  maxLength?: number
  /** What to say of an error that trying again won't help; null for the usual message. */
  problemOf?: (error: unknown) => string | null
  onSave: (name: string) => Promise<Saved>
  /** What to do with the answer, such as opening what was made. Not called once the sheet is closed. */
  onSaved?: (saved: Saved) => void
  onClose: () => void
  /** The button below the form that deletes what is named, after which the sheet closes. */
  remove?: { label: string; warning: string; onRemove: () => Promise<unknown> }
}) {
  const [name, setName] = useState(initial)
  const finish = useWhileHere((saved: Saved) => {
    onSaved?.(saved)
    onClose()
  })
  const close = useWhileHere(onClose)
  const { save, state, problem } = useSaving(async () => finish(await onSave(name)), problemOf)
  return (
    <Sheet title={title} keepOpen onClose={onClose}>
      {text && <p className="max-w-3xl text-lg md:text-xl">{text}</p>}
      <Moving
        as="form"
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <Field
          label={label}
          value={name}
          onChange={(event) => setName(event.target.value)}
          required
          pattern=".*\S.*"
          maxLength={maxLength}
          // What would be typed meanwhile would be lost; `disabled` would lose the focus.
          readOnly={state === 'saving'}
          data-autofocus
        />
        {problem && <Alert>{problem}</Alert>}
        <SaveButtons state={state} />
      </Moving>
      {remove && (
        <RemoveInSheet
          {...remove}
          onRemove={async () => {
            await remove.onRemove()
            close()
          }}
        />
      )}
    </Sheet>
  )
}
