import { useMutation } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { areSameFields, type TestFields as Fields } from '../../../convex/model/ownTests'
import { Alert } from '../../components/Alert'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import { fieldsOf, isTestChanged, missingIn, testProblem, type OwnTest } from '../../lib/tests'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'
import { ForClient } from './ForClient'

/**
 * The coach's form for changing a client's copy of a test. When the copy changes elsewhere, it says so and
 * what wasn't touched follows; saving over such a change is refused once, so that the coach checks it first.
 */
export function AdjustTest({
  test,
  firstName,
  onSaved,
  onClose,
}: {
  /** As it is now. */
  test: OwnTest
  /** The client's, as the coach calls them. */
  firstName: string | null
  /** Gets what to say to a screen reader. */
  onSaved: (said: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const [changes, setChanges] = useState<Partial<Fields>>({})
  const now = fieldsOf(test)
  // As it was when the form opened, or when the coach was last told to check it.
  const [seen, setSeen] = useState(now)
  const fields = { ...now, ...changes }
  const [missing, setMissing] = useState<string | null>(null)
  const update = useMutation(api.clientTests.update)
  const close = useWhileHere(onClose)
  const { save, state, problem, forget } = useSaving(
    async () => {
      try {
        await update({ id: test.id, fields, seen })
      } catch (error) {
        if (isTestChanged(error)) setSeen(now)
        throw error
      }
      onSaved(t('tests.adjusted', { test: test.name }))
      close()
    },
    (error) => testProblem(error, 'client', t),
  )
  const failure = missing ?? problem

  return (
    <Sheet title={test.name} keepOpen onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const missing = missingIn(fields, t)
          setMissing(missing)
          if (!missing) void save()
        }}
        className="flex flex-col gap-6"
      >
        {/* What would be changed while it is being saved would be lost once it is. */}
        <div inert={state === 'saving'} className="flex min-w-0 flex-col gap-6">
          <ForClient
            firstName={firstName}
            fields={fields}
            hasOwn={test.isMine}
            onChange={({ how, measures, decides }) => {
              // What decides is one of what is measured, so the two change together.
              setChanges(how === fields.how ? { ...changes, measures, decides } : { ...changes, how })
              setMissing(null)
              forget()
            }}
          />
        </div>
        {/* While it is being saved, the change is the one made here. */}
        {state !== 'saving' && !areSameFields(now, seen) && <Alert>{t('tests.changedMeanwhile')}</Alert>}
        {failure && <Alert>{failure}</Alert>}
        <SaveButtons state={state} onCancel={onClose} />
      </form>
    </Sheet>
  )
}
