import { useMutation } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { MAX_NAME } from '../../../convex/model/trainings'
import { ActionBar } from '../../components/ActionBar'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { BAR_BUTTON } from '../../components/classes'
import { Field } from '../../components/Field'
import { Page, PageHeader } from '../../components/Page'
import { goBackOr } from '../../lib/path'
import { missingIn, NO_FIELDS, testProblem } from '../../lib/tests'
import { useOnce } from '../../lib/useOnce'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'
import { TestFields } from './TestFields'

/** The coach's form for a new test of their own, opened from a client's tests at `home`, where it goes back to. */
export function OwnTestForm({ home, onSaved }: { home: string; onSaved: (id: Id<'ownTests'>) => void }) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  const [fields, setFields] = useState(NO_FIELDS)
  const [missing, setMissing] = useState<string | null>(null)
  const create = useMutation(api.ownTests.create)
  const leave = useWhileHere((id: Id<'ownTests'>) => {
    onSaved(id)
    goBackOr(home)
  })
  const { save, state, problem, forget } = useSaving(
    async () => leave(await create({ fields: { name, ...fields } })),
    (error) => testProblem(error, 'coach', t),
  )
  const saveOnce = useOnce(save)
  const failure = missing ?? problem ?? (state === 'failed' ? t('client.failed') : null)

  return (
    <Page>
      <PageHeader title={t('tests.newTitle')} backTo={home} />
      <form
        onSubmit={(event) => {
          event.preventDefault()
          const missing = missingIn(fields, t)
          setMissing(missing)
          if (!missing) void saveOnce()
        }}
      >
        {/* What would be changed while it is being saved would be lost once it is. */}
        <div inert={state === 'saving'} className="flex w-full max-w-4xl min-w-0 flex-col gap-4 slab bg-card-a p-4 md:p-5">
          <Field
            label={t('tests.name')}
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            pattern=".*\S.*"
            maxLength={MAX_NAME}
          />
          <TestFields
            fields={fields}
            onChange={(next) => {
              setFields(next)
              setMissing(null)
              forget()
            }}
          />
          <p className="md:text-lg">{t('tests.kept')}</p>
        </div>
        <ActionBar label={t('tests.actions')}>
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
        </ActionBar>
      </form>
    </Page>
  )
}
