import { useMutation } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { TestFields as Fields } from '../../../convex/model/ownTests'
import { Alert } from '../../components/Alert'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import { fieldsOf, missingIn, testProblem, type OwnTest } from '../../lib/tests'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'
import { ForClient } from './ForClient'

/** The coach's form for changing a client's copy of a test. What wasn't touched in it follows changes made elsewhere. */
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
  const seen = fieldsOf(test)
  const fields = { ...seen, ...changes }
  const [missing, setMissing] = useState<string | null>(null)
  const update = useMutation(api.clientTests.update)
  const close = useWhileHere(onClose)
  const { save, state, problem, forget } = useSaving(
    async () => {
      await update({ id: test.id, fields, seen })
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
        {failure && <Alert>{failure}</Alert>}
        <SaveButtons state={state} onCancel={onClose} />
      </form>
    </Sheet>
  )
}
