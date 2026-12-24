import { useState, type ReactNode } from 'react'
import { MAX_NAME } from '../../convex/model/trainings'
import { Alert } from '../components/Alert'
import { Field } from '../components/Field'
import { SaveButtons } from '../components/SaveButtons'
import { Sheet } from '../components/Sheet'
import { useSaving } from '../lib/useSaving'
import { useWhileHere } from '../lib/useWhileHere'

/** Asks for a name or another short text, and nothing else. */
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
  children,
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
  /** Below the form, such as `Remove`. */
  children?: ReactNode
}) {
  const [name, setName] = useState(initial)
  const finish = useWhileHere((saved: Saved) => {
    onSaved?.(saved)
    onClose()
  })
  const { save, state, problem } = useSaving(async () => finish(await onSave(name)), problemOf)
  return (
    <Sheet title={title} keepOpen onClose={onClose}>
      {text && <p className="max-w-3xl text-lg md:text-xl">{text}</p>}
      <form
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
          data-autofocus
        />
        {problem && <Alert>{problem}</Alert>}
        <SaveButtons state={state} onCancel={onClose} />
      </form>
      {children}
    </Sheet>
  )
}
