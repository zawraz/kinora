import { useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Id } from '../../../convex/_generated/dataModel'
import { Sheet } from '../../components/Sheet'
import type { LibraryExercise, Search } from '../../lib/library'
import { useSaving } from '../../lib/useSaving'
import { LibraryPicker } from './LibraryPicker'
import { OwnExerciseForm } from './OwnExerciseForm'

/**
 * Picks an exercise from the library or the coach's own ones, which are created, changed and deleted
 * on the way. A tapped or a newly created exercise goes to `onPick`, which decides what happens with
 * it. Until that is done the picker says so and nothing else can be picked; it also says when it fails.
 */
export function PickExerciseSheet({
  title,
  info,
  onPick,
  onClose,
  done,
}: {
  title: string
  info?: { label: string; content: ReactNode } | null
  onPick: (exercise: LibraryExercise) => Promise<unknown>
  onClose: () => void
  /** What comes once an exercise is picked, in the picker's place, under a line saying what was done. */
  done?: { message: string; content: ReactNode } | null
}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState<Search>({ text: '' })
  const [own, setOwn] = useState<{ id?: Id<'ownExercises'> } | null>(null)
  const [picked, setPicked] = useState<LibraryExercise | null>(null)
  const { save, state, forget } = useSaving(onPick)
  // Known at once, not with the next render: two taps can come before it.
  const isPicking = useRef(false)
  const pick = async (exercise: LibraryExercise) => {
    if (isPicking.current) return
    isPicking.current = true
    setPicked(exercise)
    await save(exercise)
    isPicking.current = false
  }
  // Back to the same search.
  const showPicker = () => setOwn(null)
  const pending = state === 'saving' ? picked : null

  return (
    <Sheet title={!done && own?.id ? t('own.change') : title} info={info} keepOpen onClose={onClose}>
      {/* Always the same element, for screen readers to notice its words change. */}
      <p role="status" className={done ? 'text-lg md:text-xl' : 'sr-only'}>
        {done ? done.message : pending && t('client.adding', { name: pending.name })}
      </p>
      {done ? (
        done.content
      ) : own ? (
        <OwnExerciseForm
          id={own.id}
          onSaved={(exercise) => {
            showPicker()
            // A new one was wanted here; a changed one may not be.
            if (own.id) return
            // It is saved whatever happens next, so the picker has it at hand.
            setSearch({ text: exercise.name })
            void pick(exercise)
          }}
          onCancel={showPicker}
          onRemoved={showPicker}
        />
      ) : (
        <LibraryPicker
          search={search}
          onSearch={setSearch}
          onPick={(exercise) => void pick(exercise)}
          pending={pending}
          hasFailed={state === 'failed'}
          onOwn={(id) => {
            forget()
            setOwn({ id })
          }}
        />
      )}
    </Sheet>
  )
}
