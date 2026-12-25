import { useState, type ReactNode } from 'react'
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
 * it: until it is done nothing else can be picked, and when it fails the picker says so.
 */
export function PickExerciseSheet({
  title,
  info,
  onPick,
  onClose,
  children,
}: {
  title: string
  info?: { label: string; content: ReactNode } | null
  onPick: (exercise: LibraryExercise) => Promise<unknown>
  onClose: () => void
  /** What comes once an exercise is picked, in the picker's place. */
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const [search, setSearch] = useState<Search>({ text: '' })
  const [own, setOwn] = useState<{ id?: Id<'ownExercises'> } | null>(null)
  const { save, state } = useSaving(onPick)
  // Back to the same search.
  const showPicker = () => setOwn(null)
  const isOwn = !children && own

  return (
    <Sheet title={isOwn && own.id ? t('own.change') : title} info={info} keepOpen onClose={onClose}>
      {children ||
        (own ? (
          <OwnExerciseForm
            id={own.id}
            onSaved={async (exercise) => {
              // A new one was wanted here; a changed one may not be.
              if (!own.id) {
                // It is saved whatever happens next, so the picker has it at hand.
                setSearch({ text: exercise.name })
                await save(exercise)
              }
              showPicker()
            }}
            onCancel={showPicker}
            onRemoved={showPicker}
          />
        ) : (
          <LibraryPicker
            search={search}
            onSearch={setSearch}
            onPick={(exercise) => state !== 'saving' && void save(exercise)}
            hasFailed={state === 'failed'}
            onOwn={(id) => setOwn({ id })}
          />
        ))}
    </Sheet>
  )
}
