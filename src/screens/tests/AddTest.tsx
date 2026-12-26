import { useMutation, useQuery } from 'convex/react'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import { fieldsOf, measuresText, missingIn, testProblem, type Adding } from '../../lib/tests'
import { useOnce } from '../../lib/useOnce'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'
import { ForClient } from './ForClient'

/** Gives the client a copy of one of the coach's own tests, adjusted for them, or leads to making a new one. */
export function AddTest({
  clientId,
  firstName,
  adding,
  onChange,
  onNew,
  onAdded,
  onClose,
}: {
  clientId: Id<'users'>
  /** The client's, as the coach calls them. */
  firstName: string | null
  adding: Adding
  onChange: (adding: Adding) => void
  onNew: () => void
  /** Gets what to say to a screen reader. */
  onAdded: (said: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const own = useQuery(api.ownTests.list, {})
  const chosen = own?.find(({ id }) => id === adding.ownId)
  const fields = chosen && (adding.changed[chosen.id] ?? fieldsOf(chosen))
  const [missing, setMissing] = useState<string | null>(null)
  const add = useMutation(api.clientTests.add)
  const close = useWhileHere(onClose)
  const { save, state, problem, forget } = useSaving(
    async () => {
      if (!chosen || !fields) return
      await add({ clientId, ownId: chosen.id, fields })
      onAdded(t('tests.added', { test: chosen.name }))
      close()
    },
    (error) => testProblem(error, 'client', t),
  )
  const saveOnce = useOnce(save)
  const failure = missing ?? problem
  const change = (next: Adding) => {
    onChange(next)
    setMissing(null)
    forget()
  }

  return (
    <Sheet title={firstName ? t('tests.addFor', { name: firstName }) : t('tests.addForNoName')} keepOpen onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          if (!fields) return
          const missing = missingIn(fields, t)
          setMissing(missing)
          if (!missing) void saveOnce()
        }}
        className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-10"
      >
        {/* What would be changed while it is being saved would be lost once it is. */}
        <section inert={state === 'saving'} aria-label={t('tests.own')} className="flex min-w-0 flex-col gap-3">
          <h3 className="text-xl font-extrabold md:text-2xl">{t('tests.own')}</h3>
          {own === undefined && <p role="status">{t('backend.connecting')}</p>}
          {own?.length === 0 && <p className="md:text-lg">{t('tests.noOwn')}</p>}
          {!!own?.length && (
            <ul className="flex flex-col gap-2">
              {own.map((test) => (
                <li key={test.id}>
                  <button
                    type="button"
                    aria-pressed={test.id === chosen?.id}
                    onClick={() => change({ ...adding, ownId: test.id })}
                    className="min-h-14 w-full cursor-pointer bg-quiet px-4 py-2 text-left focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action aria-pressed:bg-ink aria-pressed:text-white"
                  >
                    <strong className="block text-lg leading-snug wrap-anywhere">{test.name}</strong> {measuresText(test.measures, t)}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <Button look="quiet" className="flex items-center gap-2 self-start" onClick={onNew}>
            <Plus aria-hidden className="size-5 flex-none" />
            {t('tests.makeNew')}
          </Button>
        </section>
        {chosen && fields && (
          <div className="flex min-w-0 flex-col gap-6">
            <div inert={state === 'saving'} className="flex min-w-0 flex-col gap-6">
              <ForClient
                key={chosen.id}
                firstName={firstName}
                fields={fields}
                hasOwn
                isByList
                onChange={(next) => change({ ...adding, changed: { ...adding.changed, [chosen.id]: next } })}
              />
            </div>
            {failure && <Alert>{failure}</Alert>}
            <SaveButtons state={state} onCancel={onClose} />
          </div>
        )}
      </form>
    </Sheet>
  )
}
