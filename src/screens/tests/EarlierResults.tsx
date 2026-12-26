import { useMutation, usePaginatedQuery, useQuery } from 'convex/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import { areSameNumbers, type Numbers } from '../../../convex/model/tests'
import { Fact } from '../../components/Quantity'
import { Sheet } from '../../components/Sheet'
import { TrendChart } from '../../components/TrendChart'
import { currentLanguage } from '../../i18n'
import { formatPastDay, formatShortPastDay } from '../../lib/dates'
import { ENTRIES_AT_FIRST } from '../../lib/entries'
import { TEST_ICONS } from '../../lib/quantityIcons'
import { enteredIn, numbersIn, quantityName, resultFacts, resultProblem, resultText, testGraph, type Test, type Typed } from '../../lib/tests'
import { useKept } from '../../lib/useKept'
import { useToday } from '../../lib/useToday'
import { EntryList } from '../client/EntryList'
import { EntrySheet } from '../client/EntrySheet'
import { ResultRulers } from './ResultRuler'
import { WorkedOut } from './WorkedOut'

type Result = { date: string; numbers: Numbers }

/** Every result of a test: the graph of the number that decides whether it got better, and the list to correct them in. */
export function EarlierResults({
  clientId,
  test,
  isGone,
  onClose,
}: {
  clientId: Id<'users'>
  test: Test
  /** Whether the client doesn't have the test any more. */
  isGone: boolean
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const paged = usePaginatedQuery(api.tests.entries, { clientId, test: test.id }, { initialNumItems: ENTRIES_AT_FIRST })
  const update = useMutation(api.tests.update)
  const remove = useMutation(api.tests.remove)
  return (
    <Sheet title={test.name} onClose={onClose}>
      <div className="grid gap-8 md:gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Graph clientId={clientId} test={test} />
        <EntryList
          title={t('tests.earlier')}
          none={isGone ? t('tests.gone') : undefined}
          paged={paged}
          textOf={({ date, numbers }) => ({
            title: formatPastDay(date, now, language),
            about: (
              <span className="flex flex-wrap gap-x-4 text-lg">
                {resultFacts(test, numbers, t, language).map(({ what, text }) => (
                  <Fact key={what} icon={TEST_ICONS[what]} label={`${quantityName(test, what, t)}:`}>
                    {text}
                  </Fact>
                ))}
              </span>
            ),
          })}
          remove={(id) => remove({ id })}
          sheetOf={(entry, { onSave, ...actions }) => (
            <ResultSheet
              key={entry.id}
              clientId={clientId}
              test={test}
              entry={entry}
              isTestGone={isGone}
              onSave={(changes, seen) =>
                onSave(async () => {
                  await update({ id: entry.id, ...changes, seen })
                  const { date, numbers } = { ...seen, ...changes }
                  return t('tests.saved', { result: resultText(test, numbers, t, language), date: formatPastDay(date, now, language) })
                })
              }
              {...actions}
            />
          )}
        />
      </div>
    </Sheet>
  )
}

function Graph({ clientId, test }: { clientId: Id<'users'>; test: Test }) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const results = useKept(useQuery(api.tests.graph, { clientId, test: test.id }))
  if (results === undefined) return <p role="status">{t('backend.connecting')}</p>
  const { title, points, levels, texts } = testGraph(test, results, t, language)
  const [first, last] = [points[0], points.at(-1)]
  // None has the number that decides since the test was changed.
  if (!first || !last) return null
  const Icon = TEST_ICONS[test.decides.what]
  const what = quantityName(test, test.decides.what, t)
  const dayOf = (day: string) => formatPastDay(day, now, language)
  return (
    <section className="flex min-w-0 flex-col">
      <h3 className="flex items-center gap-3 text-xl font-extrabold md:text-2xl">
        <Icon aria-hidden className="size-6 flex-none" />
        {title}
      </h3>
      <TrendChart
        label={
          points.length === 1
            ? t('tests.graphOfOne', { what, day: dayOf(last.day), value: texts[0] })
            : t('tests.graph', { what, from: dayOf(first.day), to: dayOf(last.day), first: texts[0], last: texts.at(-1), number: points.length })
        }
        points={points}
        levels={levels}
        from={formatShortPastDay(first.day, now, language)}
        to={formatShortPastDay(last.day, now, language)}
        isLarge
      />
    </section>
  )
}

/** The form for correcting a result. What was set in it stays when the result changes elsewhere, and the rest follows it. */
function ResultSheet({
  clientId,
  test,
  entry,
  isTestGone,
  onSave,
  onRemove,
  onClose,
}: {
  clientId: Id<'users'>
  test: Test
  /** As it is in the list. */
  entry: Result & { id: Id<'testResults'> }
  isTestGone: boolean
  /** Gets only what was changed here, and the result as it was `seen` when that was saved. */
  onSave: (changes: Partial<Result>, seen: Result) => Promise<unknown>
  onRemove: () => Promise<unknown>
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const [original] = useState(entry)
  const stored = useQuery(api.tests.byId, { id: entry.id })
  // Null once it is deleted, when what was seen last stays; undefined only while it is loading.
  const found = useKept(stored ?? undefined) ?? entry
  const seen = { date: found.date, numbers: found.numbers }
  const [chosen, setChosen] = useState<string | null>(null)
  const date = chosen ?? seen.date
  const [typed, setTyped] = useState<Typed>({})
  const isWrong = enteredIn(test, seen.numbers).some(({ what, isOptional }) => typed[what] === null && !isOptional)
  const numbers = numbersIn(test, typed, seen.numbers)
  const onDay = useQuery(api.tests.onDay, date === '' ? 'skip' : { clientId, test: test.id, date })
  const taken = onDay && onDay.id !== entry.id ? onDay : null
  const isChanged = seen.date !== original.date || !areSameNumbers(seen.numbers, original.numbers)
  const textOf = (numbers: Numbers) => resultText(test, numbers, t, language)

  return (
    <EntrySheet
      title={t('tests.changeTitle')}
      date={date}
      latest={seen.date}
      onDate={setChosen}
      takenNote={taken && t('tests.taken', { result: textOf(taken.numbers) })}
      refusal={isWrong ? t('tests.invalid') : null}
      changedNote={
        isChanged ? t('tests.changed', { result: textOf(seen.numbers), date: formatPastDay(seen.date, now, language) }) : null
      }
      isGone={stored === null || isTestGone}
      goneNote={isTestGone ? t('tests.gone') : undefined}
      problemOf={(error) => resultProblem(error, t)}
      onSave={() => onSave({ ...(date !== seen.date && { date }), ...(!areSameNumbers(numbers, seen.numbers) && { numbers }) }, seen)}
      onRemove={onRemove}
      onClose={onClose}
    >
      <div className="flex max-w-lg flex-col gap-6">
        <ResultRulers test={test} saved={seen.numbers} onType={(what, value) => setTyped((before) => ({ ...before, [what]: value }))} />
        <WorkedOut test={test} numbers={isWrong ? {} : numbers} />
      </div>
    </EntrySheet>
  )
}
