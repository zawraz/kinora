import { useState } from 'react'
import { MAX_NAME } from '../../convex/model/trainings'
import { Field } from '../components/Field'
import { SaveButtons } from '../components/SaveButtons'
import { Sheet } from '../components/Sheet'
import { useSaving } from '../lib/useSaving'

/** Asks for a name, and nothing else. */
export function NameSheet({
  title,
  text,
  label,
  initial = '',
  onSave,
  onClose,
}: {
  title: string
  text?: string
  label: string
  initial?: string
  onSave: (name: string) => Promise<unknown>
  onClose: () => void
}) {
  const [name, setName] = useState(initial)
  const { save, state } = useSaving(async () => {
    await onSave(name)
    onClose()
  })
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
          maxLength={MAX_NAME}
          autoFocus
        />
        <SaveButtons state={state} onCancel={onClose} />
      </form>
    </Sheet>
  )
}
