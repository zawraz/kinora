import { useMutation, useQuery } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import type { Numbers } from '../../../convex/model/tests'
import { Alert } from '../../components/Alert'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import { currentLanguage } from '../../i18n'
import { formatPastDay } from '../../lib/dates'
import { resultProblem, resultText, type Test } from '../../lib/tests'
import { useSaving } from '../../lib/useSaving'
import { useToday } from '../../lib/useToday'
import { useWhileHere } from '../../lib/useWhileHere'
import { DateField } from '../client/DateField'
import { ResultRulers, type Typed } from './ResultRuler'
import { WorkedOut } from './WorkedOut'

/** The form for a new result of a test: its instructions, the day and the rulers, which mark the last time. */
export function NewResult({
  clientId,
  test,
  last,
  onSaved,
  onClose,
}: {
  clientId: Id<'users'>
  test: Test
  /** The numbers of the last result, if any. */
  last: Numbers | undefined
  /** Gets what to say to a screen reader. */
  onSaved: (said: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  // Today, and still that day when it is filled in past midnight.
  const [date, setDate] = useState(now)
  const [typed, setTyped] = useState<Typed>({})
  const numbers = numbersOf(typed)
  const isFull = test.measures.every(({ what }) => numbers[what] !== undefined)
  const taken = useQuery(api.tests.onDay, date === '' ? 'skip' : { clientId, test: test.id, date })
  const create = useMutation(api.tests.save)
  const close = useWhileHere(onClose)
  const { save, state, problem, forget } = useSaving(
    async () => {
      await create({ clientId, test: test.id, date, numbers, seen: taken ? { id: taken.id, numbers: taken.numbers } : null })
      onSaved(t('tests.saved', { result: resultText(test, numbers, t, language), date: formatPastDay(date, now, language) }))
      close()
    },
    (error) => resultProblem(error, t),
  )

  return (
    <Sheet title={test.name} keepOpen onClose={onClose}>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          // The browser has said by now what is missing.
          if (isFull) void save()
        }}
        className="flex flex-col gap-6"
      >
        {/* What would be changed while it is being saved would be lost once it is. */}
        <div inert={state === 'saving'} className="grid min-w-0 gap-6 md:grid-cols-2 md:gap-10">
          <div className="flex min-w-0 flex-col gap-6 max-md:border-b-2 max-md:border-ink max-md:pb-6">
            <p className="text-lg">{test.how}</p>
          </div>
          <div className="flex min-w-0 flex-col gap-6">
            <h3 className="text-xl font-extrabold md:text-2xl">{t('tests.result')}</h3>
            <DateField
              date={date}
              onChange={(day) => {
                setDate(day)
                forget()
              }}
              note={taken && t('tests.replaces', { result: resultText(test, taken.numbers, t, language) })}
            />
            <ResultRulers
              test={test}
              last={last}
              onType={(what, value) => {
                setTyped((before) => ({ ...before, [what]: value }))
                forget()
              }}
            />
            <WorkedOut test={test} numbers={numbers} />
          </div>
        </div>
        {problem && <Alert>{problem}</Alert>}
        <SaveButtons state={state} onCancel={onClose} />
      </form>
    </Sheet>
  )
}

/** What is set, without what was emptied. */
const numbersOf = (typed: Typed): Numbers => Object.fromEntries(Object.entries(typed).filter(([, value]) => value !== null))
