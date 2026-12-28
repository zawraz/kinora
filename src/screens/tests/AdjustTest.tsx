import { useMutation } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { Alert } from '../../components/Alert'
import { Remove } from '../../components/Remove'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import { missingIn, testProblem, type OwnTest } from '../../lib/tests'
import { useSaving } from '../../lib/useSaving'
import { useTestChanges } from '../../lib/useTestChanges'
import { useWhileHere } from '../../lib/useWhileHere'
import { TestFields } from './TestFields'

/** The coach's form for changing a client's copy of a test, or taking it off them. */
export function AdjustTest({
  test,
  name,
  hasResults,
  isGone,
  onSaved,
  onTakenOff,
  onClose,
}: {
  /** As it is now, or was when the form opened if it is gone. */
  test: OwnTest
  /** The client's whole name, as the coach calls them. */
  name: string | null
  /** Then it is only hidden, with them. */
  hasResults: boolean
  /** Whether the client doesn't have it any more. */
  isGone: boolean
  /** Gets what to say to a screen reader. */
  onSaved: (said: string) => void
  /** Once the test is off. The form is closed by then. */
  onTakenOff: () => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const { fields, isChanged, change, send } = useTestChanges(test)
  const [missing, setMissing] = useState<string | null>(null)
  /** From the second tap on; the answer may come after the test is gone. */
  const [isRemoving, setIsRemoving] = useState(false)
  // As it was while the client had the test: one that is gone has no results to be seen.
  const [hadResults, setHadResults] = useState(hasResults)
  if (!isGone && hadResults !== hasResults) setHadResults(hasResults)
  const update = useMutation(api.clientTests.update)
  const remove = useMutation(api.clientTests.remove)
  const close = useWhileHere(onClose)
  const closeTakenOff = useWhileHere(() => {
    onClose()
    onTakenOff()
  })
  const { save, state, problem, forget } = useSaving(
    async () => {
      await send((changes) => update({ id: test.id, ...changes }))
      onSaved(t('tests.adjusted', { test: fields.name.trim() }))
      close()
    },
    (error) => testProblem(error, 'client', t),
  )
  const isGoneElsewhere = isGone && !isRemoving
  const failure = isGoneElsewhere ? t('tests.gone') : (missing ?? problem)

  return (
    <Sheet title={test.name} text={name ? t('tests.whose', { name }) : undefined} keepOpen onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (isGone) return
          const missing = missingIn(fields, t)
          setMissing(missing)
          if (!missing) void save()
        }}
        className="flex flex-col gap-6"
      >
        {/* What would be changed while it is being saved would be lost once it is. */}
        <div inert={state === 'saving'} className="flex min-w-0 flex-col gap-6">
          <TestFields
            fields={fields}
            onChange={(next) => {
              change(next)
              setMissing(null)
              forget()
            }}
          />
        </div>
        {/* While it is being saved, the change is the one made here. */}
        {isChanged && state !== 'saving' && !isGone && <Alert>{t('tests.changedMeanwhile')}</Alert>}
        {failure && <Alert>{failure}</Alert>}
        <SaveButtons state={state} onCancel={onClose} />
      </form>
      {!isGoneElsewhere && (
        <div className="flex flex-col border-t-2 border-ink pt-6">
          <Remove
            label={t('tests.takeOff')}
            warning={t(hadResults ? 'tests.takeOffWithResults' : 'tests.takeOffWarning')}
            onRemove={async () => {
              setIsRemoving(true)
              try {
                await remove({ id: test.id })
              } catch (error) {
                setIsRemoving(false)
                throw error
              }
              onSaved(t('tests.wasTakenOff', { test: test.name }))
              closeTakenOff()
            }}
          />
        </div>
      )}
    </Sheet>
  )
}
