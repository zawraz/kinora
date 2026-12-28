import { useMutation, useQuery } from 'convex/react'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { areSameFields, type TestFields as Fields } from '../../../convex/model/ownTests'
import { ActionBar } from '../../components/ActionBar'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { BAR_BUTTON } from '../../components/classes'
import { Message } from '../../components/Message'
import { Page, PageHeader } from '../../components/Page'
import { Remove } from '../../components/Remove'
import { goBackOr } from '../../lib/path'
import { fieldsOf, missingIn, NO_FIELDS, testProblem } from '../../lib/tests'
import { useUnsaved } from '../../lib/unsaved'
import { useKept } from '../../lib/useKept'
import { useOnce } from '../../lib/useOnce'
import { useSaving } from '../../lib/useSaving'
import { useTestChanges } from '../../lib/useTestChanges'
import { useWhileHere } from '../../lib/useWhileHere'
import { TestFields } from './TestFields'

/** The coach's form for a new test of their own, opened from a client's tests at `home`, where it goes back to. */
export function OwnTestForm({ home, onSaved }: { home: string; onSaved: (id: Id<'ownTests'>) => void }) {
  const { t } = useTranslation()
  const [fields, setFields] = useState(NO_FIELDS)
  useUnsaved(!areSameFields(fields, NO_FIELDS))
  const create = useMutation(api.ownTests.create)
  const leave = useWhileHere((id: Id<'ownTests'>) => {
    onSaved(id)
    goBackOr(home)
  })
  return <Form home={home} fields={fields} note={t('tests.kept')} onChange={setFields} onSave={async () => leave(await create({ fields }))} />
}

/** The same form for one they have, which can be deleted there too. Copies that clients have stay as they are. */
export function ChangeOwnTest({
  home,
  id,
  ...actions
}: {
  home: string
  /** From the address, so it may be no test's at all. */
  id: string
  onSaved: (id: Id<'ownTests'>) => void
  onRemoved: () => void
}) {
  const { t } = useTranslation()
  const own = useQuery(api.ownTests.list, {})
  const found = own?.find((test) => test.id === id)
  // As it was last, once it is deleted elsewhere.
  const test = useKept(found)
  if (test) return <Change home={home} test={test} isGone={!found} {...actions} />
  if (own === undefined) return <Message>{t('backend.connecting')}</Message>
  return (
    <Page>
      <PageHeader title={t('tests.newTitle')} backTo={home} />
      <p className="text-lg">{t('tests.gone')}</p>
    </Page>
  )
}

function Change({
  home,
  test,
  isGone,
  onSaved,
  onRemoved,
}: {
  home: string
  test: Fields & { id: Id<'ownTests'> }
  isGone: boolean
  onSaved: (id: Id<'ownTests'>) => void
  onRemoved: () => void
}) {
  const { t } = useTranslation()
  const { fields, isChanged, change, send } = useTestChanges(test)
  useUnsaved(!areSameFields(fields, fieldsOf(test)))
  /** From the second tap on; the answer may come after the test is gone. */
  const [isRemoving, setIsRemoving] = useState(false)
  const update = useMutation(api.ownTests.update)
  const remove = useMutation(api.ownTests.remove)
  const leave = useWhileHere((tell: () => void) => {
    tell()
    goBackOr(home)
  })
  const isGoneElsewhere = isGone && !isRemoving
  return (
    <Form
      home={home}
      fields={fields}
      note={t('tests.copiesStay')}
      isChanged={isChanged && !isGone}
      isGone={isGoneElsewhere}
      onChange={change}
      onSave={async () => {
        await send((changes) => update({ id: test.id, ...changes }))
        leave(() => onSaved(test.id))
      }}
    >
      {!isGoneElsewhere && (
        <Remove
          inBar
          label={t('tests.removeOwn')}
          warning={t('tests.removeOwnWarning')}
          onRemove={async () => {
            setIsRemoving(true)
            try {
              await remove({ id: test.id })
            } catch (error) {
              setIsRemoving(false)
              throw error
            }
            leave(onRemoved)
          }}
        />
      )}
    </Form>
  )
}

function Form({
  home,
  fields,
  note,
  isChanged = false,
  isGone = false,
  onChange,
  onSave,
  children,
}: {
  home: string
  fields: Fields
  /** What saving means for clients. */
  note: string
  /** Whether the test was changed elsewhere since the form was opened. */
  isChanged?: boolean
  /** Whether it was deleted elsewhere. */
  isGone?: boolean
  onChange: (fields: Fields) => void
  onSave: () => Promise<void>
  /** More buttons. */
  children?: ReactNode
}) {
  const { t } = useTranslation()
  const [missing, setMissing] = useState<string | null>(null)
  const { save, state, problem, forget } = useSaving(onSave, (error) => testProblem(error, 'coach', t))
  const saveOnce = useOnce(save)
  const failure = isGone ? t('tests.gone') : (missing ?? problem ?? (state === 'failed' ? t('client.failed') : null))

  return (
    <Page>
      <PageHeader title={t('tests.newTitle')} backTo={home} />
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (isGone) return
          const missing = missingIn(fields, t)
          setMissing(missing)
          if (!missing) void saveOnce()
        }}
      >
        {/* What would be changed while it is being saved would be lost once it is. */}
        <div inert={state === 'saving'} className="flex w-full max-w-4xl min-w-0 flex-col gap-4 slab bg-card-a p-4 md:p-5">
          <TestFields
            fields={fields}
            onChange={(next) => {
              onChange(next)
              setMissing(null)
              forget()
            }}
          />
          <p className="md:text-lg">{note}</p>
        </div>
        <ActionBar label={t('tests.actions')}>
          {/* While it is being saved, the change is the one made here. */}
          {isChanged && state !== 'saving' && (
            <div className="basis-full">
              <Alert>{t('tests.changedMeanwhile')}</Alert>
            </div>
          )}
          {failure && (
            <div className="basis-full">
              <Alert>{failure}</Alert>
            </div>
          )}
          <Button type="submit" look="action" className={`flex-1 md:flex-none ${BAR_BUTTON}`} disabled={state === 'saving'}>
            {t('tests.saveOwn')}
          </Button>
          <Button look="quiet" className={`flex-1 md:flex-none ${BAR_BUTTON}`} onClick={() => goBackOr(home)}>
            {t('client.cancel')}
          </Button>
          {children}
        </ActionBar>
      </form>
    </Page>
  )
}
