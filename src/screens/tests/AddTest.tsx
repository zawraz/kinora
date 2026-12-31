import { useMutation, useQuery } from 'convex/react'
import { Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import type { TestFields } from '../../../convex/model/ownTests'
import { Alert } from '../../components/Alert'
import { ICON_BUTTON } from '../../components/classes'
import { Button } from '../../components/Button'
import { Moving } from '../../components/Moving'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import { MOVES } from '../../lib/moves'
import { fieldsOf, measuresText, missingIn, testProblem, withChanges, type Adding } from '../../lib/tests'
import { useOnce } from '../../lib/useOnce'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'
import { ForClient } from './ForClient'

/**
 * Gives the client a copy of one of the coach's own tests, adjusted for them, or brings back one that was
 * taken off them. Leads to making a new test of the coach's, and to changing one.
 */
export function AddTest({
  clientId,
  firstName,
  adding,
  onChange,
  onNew,
  onChangeOwn,
  onAdded,
  onClose,
}: {
  clientId: Id<'users'>
  /** The client's, as the coach calls them. */
  firstName: string | null
  adding: Adding
  onChange: (adding: Adding) => void
  onNew: () => void
  onChangeOwn: (id: Id<'ownTests'>) => void
  /** Gets what to say to a screen reader. */
  onAdded: (said: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const own = useQuery(api.ownTests.list, {})
  const takenOff = useQuery(api.clientTests.takenOff, { clientId })
  const chosenOwn = own?.find(({ id }) => id === adding.chosenId)
  const chosenBefore = takenOff?.find(({ id }) => id === adding.chosenId)
  const chosen = chosenOwn ?? chosenBefore
  const fields = chosen && { ...fieldsOf(chosen), ...adding.changes[chosen.id] }
  const [missing, setMissing] = useState<string | null>(null)
  const add = useMutation(api.clientTests.add)
  const restore = useMutation(api.clientTests.restore)
  const close = useWhileHere(onClose)
  const { save, state, problem, forget } = useSaving(
    async () => {
      if (!fields) return
      if (chosenOwn) await add({ clientId, ownId: chosenOwn.id, fields })
      else if (chosenBefore) await restore({ id: chosenBefore.id, fields, seen: fieldsOf(chosenBefore) })
      onAdded(t('tests.added', { test: fields.name.trim() }))
      close()
    },
    (error) => testProblem(error, 'client', t),
  )
  const saveOnce = useOnce(save)
  const failure = missing ?? problem
  const isGone = adding.chosenId !== undefined && !!own && !!takenOff && !chosen && state !== 'saving'
  const change = (next: Adding) => {
    onChange(next)
    setMissing(null)
    forget()
  }
  const choice = (test: TestFields & { id: NonNullable<Adding['chosenId']> }) => (
    <TestChoice test={test} isChosen={test.id === chosen?.id} onChoose={() => change({ ...adding, chosenId: test.id })} />
  )

  return (
    <Sheet title={firstName ? t('tests.addFor', { name: firstName }) : t('tests.addForNoName')} keepOpen onClose={onClose}>
      <Moving
        as="form"
        only={MOVES}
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
        <div inert={state === 'saving'} className="flex min-w-0 flex-col gap-6">
          {!!takenOff?.length && (
            <section aria-label={t('tests.takenOff')} className="flex min-w-0 flex-col gap-3">
              <h3 className="text-xl font-extrabold md:text-2xl">{t('tests.takenOff')}</h3>
              <ul className="flex flex-col gap-2">
                {takenOff.map((test) => (
                  <li key={test.id} className="flex">
                    {choice(test)}
                  </li>
                ))}
              </ul>
            </section>
          )}
          <section aria-label={t('tests.own')} className="flex min-w-0 flex-col gap-3">
            <h3 className="text-xl font-extrabold md:text-2xl">{t('tests.own')}</h3>
            {own === undefined && <p role="status">{t('backend.connecting')}</p>}
            {own?.length === 0 && <p className="md:text-lg">{t('tests.noOwn')}</p>}
            {!!own?.length && (
              <ul className="flex flex-col gap-2">
                {own.map((test) => (
                  <li key={test.id} className="flex gap-2">
                    {choice(test)}
                    <button
                      type="button"
                      aria-label={t('tests.changeOwn', { test: test.name })}
                      onClick={() => onChangeOwn(test.id)}
                      className={`${ICON_BUTTON} min-h-14`}
                    >
                      <Pencil aria-hidden className="size-5" />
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
        </div>
        {isGone && (
          <div>
            <Alert>{t('tests.gone')}</Alert>
          </div>
        )}
        {chosen && fields && (
          <Moving className="flex min-w-0 flex-col gap-6">
            <div inert={state === 'saving'} className="flex min-w-0 flex-col gap-6">
              <ForClient
                key={chosen.id}
                firstName={firstName}
                fields={fields}
                hasOwn={!!chosenOwn}
                onChange={(next) =>
                  change({ ...adding, changes: { ...adding.changes, [chosen.id]: withChanges(adding.changes[chosen.id] ?? {}, fields, next) } })
                }
              />
            </div>
            {failure && <Alert>{failure}</Alert>}
            <SaveButtons state={state} />
          </Moving>
        )}
      </Moving>
    </Sheet>
  )
}

/** One of the tests to choose from, with what it measures. */
function TestChoice({ test, isChosen, onChoose }: { test: TestFields; isChosen: boolean; onChoose: () => void }) {
  const { t } = useTranslation()
  return (
    <button
      type="button"
      aria-pressed={isChosen}
      onClick={onChoose}
      className="min-h-14 min-w-0 flex-1 cursor-pointer bg-quiet px-4 py-2 text-left focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action aria-pressed:bg-ink aria-pressed:text-white"
    >
      <strong className="block text-lg leading-snug wrap-anywhere">{test.name}</strong> {measuresText(test.measures, t)}
    </button>
  )
}
