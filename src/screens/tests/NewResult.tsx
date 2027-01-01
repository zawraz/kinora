import { useMutation, useQuery } from 'convex/react'
import type { TFunction } from 'i18next'
import { CircleCheck, Timer } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import type { Numbers } from '../../../convex/model/tests'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { Moving } from '../../components/Moving'
import { SaveButtons } from '../../components/SaveButtons'
import { Sheet } from '../../components/Sheet'
import { currentLanguage } from '../../i18n'
import { formatPastDay, today } from '../../lib/dates'
import { formatClock, formatTime } from '../../lib/endurance'
import { settle } from '../../lib/enduranceTimer'
import { startTest, testRunId } from '../../lib/testRuns'
import { numbersIn, resultProblem, resultText, type Test, type Typed } from '../../lib/tests'
import { unlockSounds } from '../../lib/timerSounds'
import { useRun } from '../../lib/useRun'
import { useSaving } from '../../lib/useSaving'
import { useToday } from '../../lib/useToday'
import { useWhileHere } from '../../lib/useWhileHere'
import { DateField } from '../client/DateField'
import { DiscardTimer } from '../endurance/DiscardTimer'
import { ResultRulers } from './ResultRuler'
import { WorkedOut } from './WorkedOut'

/**
 * The form for a new result of a test: its instructions with the timer, when it takes a set time, then the
 * day and the rulers, which mark the last time. A timer that has ended stays until its result is saved.
 */
export function NewResult({
  clientId,
  userId,
  test,
  last,
  isGone,
  onTimer,
  onSaved,
  onClose,
}: {
  clientId: Id<'users'>
  /** Who is signed in, whose timer it is. */
  userId: Id<'users'>
  test: Test
  /** The numbers of the last result, if any. */
  last: Numbers | undefined
  /** Whether the client doesn't have the test any more; what is typed stays all the same. */
  isGone: boolean
  /** Once the timer has been started. */
  onTimer: () => void
  /** Gets what to say to a screen reader. */
  onSaved: (said: string) => void
  onClose: () => void
}) {
  const { t } = useTranslation()
  const language = currentLanguage()
  const now = useToday()
  const { run: kept, start, discard } = useRun(userId, testRunId(clientId, test.id))
  const run = kept && settle(kept, Date.now())
  // The day the timer was started, else today; still that day when it is filled in past midnight.
  const [date, setDate] = useState(run?.date ?? now)
  const [isDayChosen, setIsDayChosen] = useState(false)
  const [isDiscarded, setIsDiscarded] = useState(false)
  const [typed, setTyped] = useState<Typed>({})
  const numbers = numbersIn(test, typed)
  const isFull = test.measures.every(({ what }) => numbers[what] !== undefined)
  const taken = useQuery(api.tests.onDay, date === '' ? 'skip' : { clientId, test: test.id, date })
  const create = useMutation(api.tests.save)
  const close = useWhileHere(onClose)
  const { save, state, problem: refusal, forget } = useSaving(
    async () => {
      await create({ clientId, test: test.id, date, numbers, seen: taken ? { id: taken.id, numbers: taken.numbers } : null })
      onSaved(t('tests.saved', { result: resultText(test, numbers, t, language), date: formatPastDay(date, now, language) }))
      close()
      if (kept) discard(kept)
    },
    (error) => resultProblem(error, t),
  )
  const problem = isGone ? t('tests.gone') : refusal

  return (
    <Sheet title={test.name} keepOpen onClose={onClose}>
      <Moving
        as="form"
        onSubmit={(event) => {
          event.preventDefault()
          // The browser has said by now what is missing.
          if (isFull && !isGone) void save()
        }}
        className="flex flex-col gap-6"
      >
        {/* What would be changed while it is being saved would be lost once it is. */}
        <div inert={state === 'saving'} className="grid min-w-0 gap-6 md:grid-cols-2 md:gap-10">
          <div className="flex min-w-0 flex-col gap-6 max-md:border-b-2 max-md:border-ink max-md:pb-6">
            <p className="text-lg wrap-anywhere whitespace-pre-line">{test.how}</p>
            {test.seconds !== undefined &&
              (run?.endedAt ? (
                <>
                  <p tabIndex={-1} data-autofocus className="flex items-center gap-2 text-lg font-semibold outline-none">
                    <CircleCheck aria-hidden className="size-5 flex-none" />
                    {timeText(run.parts[0]!.seconds, test.seconds, t)}
                  </p>
                  <DiscardTimer
                    className="md:self-start"
                    onDiscard={() => {
                      discard()
                      setIsDiscarded(true)
                      if (isDayChosen) return
                      setDate(today())
                      forget()
                    }}
                  />
                </>
              ) : (
                <Button
                  className="flex items-center justify-center gap-2.5 md:self-start"
                  // In the place of the button that discarded the one before.
                  autoFocus={isDiscarded}
                  onClick={() => {
                    unlockSounds()
                    start(startTest(test, test.seconds!, today(), Date.now()))
                    onTimer()
                  }}
                >
                  <Timer aria-hidden className="size-5 flex-none" />
                  {t('tests.startTimer', { time: formatTime(test.seconds) })}
                </Button>
              ))}
          </div>
          <div className="flex min-w-0 flex-col gap-6">
            <h3 className="text-xl font-extrabold md:text-2xl">{t('tests.result')}</h3>
            <DateField
              isWide
              date={date}
              onChange={(day) => {
                setDate(day)
                setIsDayChosen(true)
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
        <SaveButtons state={state} />
      </Moving>
    </Sheet>
  )
}

/** What the timer got to: "5 min done", or "Stopped after 3:12". */
const timeText = (done: number, planned: number, t: TFunction) =>
  done < planned ? t('tests.stoppedAfter', { time: formatClock(done) }) : t('tests.timeUp', { time: formatTime(planned) })
