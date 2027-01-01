import { History } from 'lucide-react'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { numberOf, type Numbers } from '../../../convex/model/tests'
import { Button } from '../../components/Button'
import { EnduranceFact, LevelName } from '../../components/EnduranceFacts'
import { currentLanguage } from '../../i18n'
import { formatTime } from '../../lib/endurance'
import { end, leftOf, settle, type Run } from '../../lib/enduranceTimer'
import { nextText, numberText, type BuiltInTest } from '../../lib/tests'
import { useNow } from '../../lib/useRun'
import { useRunSounds } from '../../lib/useRunSounds'
import { useWakeLock } from '../../lib/useWakeLock'
import { CountDown, TimerButtons, TimerPage } from '../endurance/TimerFrame'

/** The live timer of a test. When its time is up, or it is stopped, the result comes next. */
export function TestTimer({
  test,
  run: kept,
  change,
  last,
  onBack,
  onEnd,
}: {
  test: BuiltInTest
  /** As it is kept on the device. */
  run: Run
  change: (next: (run: Run, now: number) => Run) => void
  /** The last result, if it is known. */
  last: Numbers | undefined
  onBack: () => void
  onEnd: () => void
}) {
  const { t } = useTranslation()
  const now = useNow()
  const run = settle(kept, now)
  const isOver = run.endedAt !== null
  useRunSounds(run, now)
  useWakeLock(!isOver)
  useEffect(() => {
    if (isOver) onEnd()
  }, [isOver]) // eslint-disable-line react-hooks/exhaustive-deps
  if (isOver) return null

  const { seconds } = run.planned[0]!
  const { what } = test.decides
  const value = last && numberOf(test, last, what)
  return (
    <TimerPage title={test.name} onBack={onBack}>
      <article className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto slab bg-card-a p-4 md:p-8 short:gap-2 short:p-3 short:md:p-6">
        <CountDown
          facts={
            <>
              <EnduranceFact what="time">{formatTime(seconds)}</EnduranceFact>
              <LevelName level={test.level} />
            </>
          }
          left={leftOf(run, now)}
          seconds={seconds}
          under={
            value != null && (
              <span className="flex items-center gap-2.5">
                <History aria-hidden className="size-6 flex-none" />
                {t('tests.lastTime', { result: numberText(test, what, value, t, currentLanguage()) })}
              </span>
            )
          }
          next={nextText(test, t, currentLanguage())}
        />
      </article>
      <TimerButtons>
        <Button look="quiet" onClick={() => change(end)}>
          {t('tests.stop')}
        </Button>
      </TimerButtons>
    </TimerPage>
  )
}
