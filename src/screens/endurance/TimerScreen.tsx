import { useMutation } from 'convex/react'
import { CircleCheck, Pause, Play, Timer } from 'lucide-react'
import { useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import type { Id } from '../../../convex/_generated/dataModel'
import { api } from '../../../convex/_generated/api'
import { effortsOf, MAX_METERS, type Effort, type Paces } from '../../../convex/model/endurance'
import type { LevelTests } from '../../../convex/model/tests'
import { ActionBar } from '../../components/ActionBar'
import { Alert } from '../../components/Alert'
import { Block } from '../../components/Block'
import { Button } from '../../components/Button'
import { BAR_BUTTON } from '../../components/classes'
import { EffortBlocks } from '../../components/EffortBlocks'
import { EnduranceFact, LevelName } from '../../components/EnduranceFacts'
import { Page, PageHeader } from '../../components/Page'
import { Runner } from '../../components/Runner'
import { Title } from '../../components/Title'
import {
  effortName,
  formatClock,
  formatPace,
  formatPulse,
  formatTime,
  partName,
  sameEffort,
  type EnduranceDone,
} from '../../lib/endurance'
import {
  addNumbers,
  close,
  doneOf,
  end,
  hasMore,
  leftOf,
  pause,
  phaseOf,
  reopen,
  restLeftOf,
  resume,
  settle,
  startNext,
  type Run,
} from '../../lib/enduranceTimer'
import { goBackOr, goTo, HOME, trainingPath } from '../../lib/path'
import { forgetDoneDraft } from '../../lib/useDoneDraft'
import { useFit } from '../../lib/useFit'
import { useNow } from '../../lib/useRun'
import { useOnce } from '../../lib/useOnce'
import { useSaving } from '../../lib/useSaving'
import { useWakeLock } from '../../lib/useWakeLock'
import { useWhileHere } from '../../lib/useWhileHere'
import { DiscardTimer } from './DiscardTimer'
import { EachPart, Totals } from './DoneNumbers'
import { PartRulers } from './DoneRulers'
import { NumbersSheet } from './NumbersSheet'
import { RulerForm } from './RulerForm'
import type { Saved } from './RunScreen'

type Change = (next: (run: Run, now: number) => Run) => void

/** The live timer: one part after another, then all of them to look over and send. */
export function TimerScreen({
  id,
  run: kept,
  change,
  discard,
  last,
  paces = {},
  tests = {},
  isThere,
  onDiscard,
  onSaved,
}: {
  id: Id<'trainings'>
  /** As it is kept on the device. */
  run: Run
  change: Change
  discard: (sent: Run) => void
  /** The last time; null until it is known, or without one. */
  last: EnduranceDone | null
  paces?: Paces
  tests?: LevelTests
  /** Whether the training's own screen leads here, to go back to. */
  isThere: boolean
  /** Throws the timer away; only where that can't be done from the training. */
  onDiscard?: () => void
  /** Once a training, not a section, is saved. */
  onSaved: (saved: Saved) => void
}) {
  const now = useNow()
  const run = settle(kept, now)
  const phase = phaseOf(run, now)
  const home = isThere ? trainingPath(id) : HOME
  useWakeLock(phase === 'running' || (phase === 'between' && !!restLeftOf(run, now)))

  if (phase === 'over') return <EndScreen id={id} run={kept} change={change} discard={discard} last={last} paces={paces} tests={tests} home={home} onDiscard={onDiscard} onSaved={onSaved} />
  return <LiveScreen run={run} now={now} change={change} last={last} paces={paces} tests={tests} home={home} onDiscard={onDiscard} />
}

/** The effort that is on, or the one that has just ended. The page is as tall as the window. */
function LiveScreen({
  run,
  now,
  change,
  last,
  paces,
  tests,
  home,
  onDiscard,
}: {
  run: Run
  now: number
  change: Change
  last: EnduranceDone | null
  paces: Paces
  tests: LevelTests
  home: string
  onDiscard?: () => void
}) {
  const { t } = useTranslation()
  const form = useRef<HTMLFormElement>(null)
  /** Goes on unless a typed number can't be true, which the browser then says. */
  const goOn = (next: Parameters<Change>[0]) => {
    if (form.current?.reportValidity() ?? true) change(next)
  }
  const { box, card } = useFit<HTMLDivElement, HTMLElement>()
  const phase = phaseOf(run, now)
  const isBetween = phase === 'between'
  const efforts = effortsOf(run.planned)
  const effort = efforts[run.place]
  const next = efforts[run.place + 1]
  const restLeft = restLeftOf(run, now)
  const name = effortName(effort, t)

  // The button that was pressed is gone in the next phase: the keyboard goes on from the heading.
  const heading = useRef<HTMLHeadingElement>(null)
  const shown = `${run.place}:${isBetween}`
  const before = useRef(shown)
  useLayoutEffect(() => {
    if (before.current === shown) return
    before.current = shown
    if (!document.activeElement || document.activeElement === document.body) heading.current?.focus()
  }, [shown])

  return (
    <main className="mx-auto flex h-[calc(100dvh-theme(--spacing-header)-var(--footer,0px))] w-full max-w-[100rem] flex-none flex-col gap-4 overflow-hidden p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:gap-6 md:px-12 md:py-6 short:gap-3 tiny:gap-2 tiny:pt-2 tiny:pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex flex-none items-start justify-between gap-4">
        <div className="min-w-0 tiny:max-md:[&_h1]:text-2xl short:md:[&_h1]:text-5xl">
          <Title>{run.name}</Title>
        </div>
        <Button look="quiet" className="flex-none tiny:max-md:min-h-11" onClick={() => goBackOr(home)}>
          {t('client.back')}
        </Button>
      </div>
      {/* The clock is never read out by itself, only that something has ended. */}
      <p aria-live="polite" className="sr-only">
        {isBetween && [t('endurance.ended', { name }), restLeft === 0 && t('endurance.restOver')].filter(Boolean).join(' ')}
      </p>
      <EffortBlocks
        parts={run.planned}
        at={{ place: run.place, isResting: isBetween }}
        label={t('endurance.where', { name })}
        className="h-20 flex-none pt-6 md:h-28 tiny:max-md:h-16 short:md:h-20"
      />
      <div ref={box} className="flex min-h-0 flex-1 flex-col">
        <article
          ref={card}
          className="relative flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto slab bg-card-a p-4 md:p-8 short:gap-2 short:p-3 short:md:p-6 tight:gap-1.5"
        >
          {isBetween && restLeft !== null && (
            <div className="flex flex-none items-center gap-4 border-2 border-ink bg-panel px-4 py-3 short:py-1.5 tight:py-0.5">
              <Timer aria-hidden className="size-7 flex-none" />
              <p className="min-w-0 flex-1 leading-snug md:text-lg">
                <strong className="block">{t('endurance.rest')}</strong>
                {t(`endurance.resting.${effort.rest!.kind}`, { time: formatTime(effort.rest!.seconds) })}
              </p>
              <span role="timer" aria-label={t('endurance.restLeft')} className="text-4xl font-extrabold tabular-nums md:text-5xl short:text-3xl">
                {formatClock(restLeft)}
              </span>
            </div>
          )}
          <h2
            ref={heading}
            tabIndex={-1}
            className="flex flex-none items-center gap-3 text-2xl font-extrabold outline-none md:text-4xl short:md:text-3xl tight:max-md:text-xl"
          >
            <Runner className="size-8 flex-none md:size-10 short:size-7" />
            {name}
          </h2>
          {isBetween ? (
            <PartNumbers key={run.place} form={form} run={run} effort={effort} last={last} paces={paces} tests={tests} change={change} />
          ) : (
            <Clock run={run} now={now} effort={effort} next={next} pace={effort.role === 'main' ? paces[effort.level] : undefined} />
          )}
        </article>
      </div>
      <div className="flex flex-none gap-3 flex-wrap *:flex-1 max-md:*:px-3! tiny:max-md:*:min-h-12">
        {!isBetween ? (
          <>
            <Button look="quiet" className="flex items-center justify-center gap-2.5" onClick={() => change(phase === 'paused' ? resume : pause)}>
              {phase === 'paused' ? <Play aria-hidden className="size-5" /> : <Pause aria-hidden className="size-5" />}
              {t(phase === 'paused' ? 'endurance.resume' : 'endurance.pause')}
            </Button>
            <Button look="quiet" onClick={() => change(end)}>
              {t('endurance.endNow')}
            </Button>
          </>
        ) : next ? (
          <>
            <Button look="quiet" className="flex-none!" onClick={() => goOn(close)}>
              {t('endurance.finishHere')}
            </Button>
            <Button look="action" onClick={() => goOn(startNext)}>
              {next.interval
                ? t('endurance.start.interval', { number: next.interval.number })
                : t(`endurance.start.${next.role}`)}
            </Button>
          </>
        ) : (
          <Button look="action" onClick={() => goOn(close)}>
            {t('workout.finish')}
          </Button>
        )}
        {onDiscard && <DiscardTimer className="basis-full!" onDiscard={onDiscard} />}
      </div>
    </main>
  )
}

/** What the effort is, how long is left of it, and what comes after. */
function Clock({ run, now, effort, next, pace }: { run: Run; now: number; effort: Effort; next: Effort | undefined; pace: number | undefined }) {
  const { t } = useTranslation()
  const { seconds, level, pulse, rest } = effort
  const left = leftOf(run, now)
  const clock = formatClock(left)
  const nextName = next && (next.interval ? t('endurance.intervalNumber', { number: next.interval.number }) : partName(next, t))
  return (
    <>
      <p className="flex flex-none flex-wrap items-center gap-x-4 gap-y-1 text-lg font-bold md:text-2xl short:max-md:text-base">
        <EnduranceFact what="time">{formatTime(seconds)}</EnduranceFact>
        <LevelName level={level} />
        {pulse && <EnduranceFact what="pulse">{formatPulse(pulse, t)}</EnduranceFact>}
      </p>
      <div className="@container my-auto flex flex-none flex-col gap-3 md:gap-6 short:gap-2">
        <span
          role="timer"
          aria-label={t('endurance.timeLeft')}
          // As large as it can be: a longer time has smaller digits.
          style={{ '--fit': `${135 / clock.length}cqw` } as CSSProperties}
          className="self-center text-[min(6rem,var(--fit))] leading-none font-extrabold tabular-nums md:text-[min(10rem,var(--fit))] short:text-[min(5rem,var(--fit))] short:md:text-[min(7rem,var(--fit))]"
        >
          {clock}
        </span>
        <span aria-hidden className="flex h-5 border-3 border-ink bg-white">
          <span className="bg-ink" style={{ width: `${100 - (100 * left) / seconds}%` }} />
        </span>
        {pace !== undefined && (
          <p className="flex justify-center text-xl font-semibold short:text-lg">
            <EnduranceFact what="pace">{t('endurance.aboutPace', { pace: formatPace(pace) })}</EnduranceFact>
          </p>
        )}
      </div>
      {next && nextName && (
        <p className="flex-none border-t-2 border-ink pt-3 md:pt-4 md:text-lg short:pt-2">
          <strong>{t('endurance.nextUp')}</strong>{' '}
          {rest ? t(`endurance.restThen.${rest.kind}`, { time: formatTime(rest.seconds), number: next.interval?.number }) : nextName}
        </p>
      )}
    </>
  )
}

/** The effort that has ended, and what the client can say about it. */
function PartNumbers({
  form,
  run,
  effort,
  last,
  paces,
  tests,
  change,
}: {
  form: RefObject<HTMLFormElement | null>
  run: Run
  effort: Effort
  last: EnduranceDone | null
  paces: Paces
  tests: LevelTests
  change: Change
}) {
  const { t } = useTranslation()
  const { place, planned } = run
  const part = run.parts[place]
  // What the rulers begin with; from then on they keep it themselves.
  const [start] = useState(part)
  return (
    <>
      <p className="flex flex-none items-center gap-2 text-lg md:text-xl">
        <CircleCheck role="img" aria-label={t('client.done')} className="size-5 flex-none" />
        {part && t('endurance.minutes', { time: formatClock(part.seconds) })}
      </p>
      <div role="group" aria-label={t('endurance.howDidItGo')} className="flex flex-col gap-2 md:gap-4 short:gap-1">
        <p aria-hidden className="font-semibold md:text-lg short:max-md:text-sm">
          {t('endurance.howDidItGo')}
        </p>
        <RulerForm form={form} className="grid gap-4 md:grid-cols-2 md:gap-8 short:gap-2">
          <PartRulers
            effort={effort}
            start={start ?? {}}
            last={sameEffort(last, planned, place)}
            paces={paces}
            tests={tests}
            onChange={(numbers) => change((run) => addNumbers(run, place, numbers))}
          />
        </RulerForm>
      </div>
    </>
  )
}

/** All that was done, to be corrected and sent. It stays on the device until it is saved. */
function EndScreen({
  id,
  run,
  change,
  discard,
  last,
  paces,
  tests,
  home,
  onDiscard,
  onSaved,
}: {
  id: Id<'trainings'>
  run: Run
  change: Change
  discard: (sent: Run) => void
  last: EnduranceDone | null
  paces: Paces
  tests: LevelTests
  home: string
  onDiscard?: () => void
  onSaved: (saved: Saved) => void
}) {
  const { t } = useTranslation()
  const [open, setOpen] = useState<number | null>(null)
  const saveDone = useMutation(api.endurance.save)
  const { step, date, isSection } = run
  const done = doneOf(run)
  const isTooLong = (done.meters ?? 0) > MAX_METERS
  const leave = useWhileHere((saved: Saved) => (isSection ? goTo(home, { replace: true }) : onSaved(saved)))
  const { save, state } = useSaving(async () => {
    const saved = await saveDone({ id, step, date, done, isComplete: !isSection })
    forgetDoneDraft(id, step)
    leave(saved)
    discard(run)
  })
  const send = useOnce(save)
  const isShort = hasMore(run)

  return (
    <Page>
      <PageHeader title={run.name} text={t(isShort ? 'endurance.finishedEarlier' : 'endurance.allDone')} backTo={home} />
      <div className="flex flex-col gap-6 lg:flex-row-reverse lg:items-start lg:gap-10">
        <div className="lg:w-88 lg:flex-none">
          <Block title={t('endurance.inAll')}>
            <Totals done={done} />
          </Block>
        </div>
        <div className="min-w-0 flex-1">
          <Block title={t('endurance.eachPart')}>
            <EachPart done={done} onChange={setOpen} />
          </Block>
        </div>
      </div>
      <ActionBar label={t('workout.actions')}>
        {(isTooLong || state === 'failed') && (
          <div className="basis-full">
            <Alert>{isTooLong ? t('endurance.tooFar', { km: MAX_METERS / 1000 }) : t('client.failed')}</Alert>
          </div>
        )}
        <Button look="action" className={`flex-1 md:flex-none ${BAR_BUTTON}`} disabled={state === 'saving' || isTooLong} onClick={() => void send()}>
          {t(isSection ? 'endurance.done' : 'endurance.finish')}
        </Button>
        {isShort && (
          <Button look="quiet" className={`flex-1 md:flex-none ${BAR_BUTTON}`} disabled={state === 'saving'} onClick={() => change(reopen)}>
            {t('endurance.goOn')}
          </Button>
        )}
        {onDiscard && state !== 'saving' && <DiscardTimer className={`flex-1 md:flex-none ${BAR_BUTTON}`} onDiscard={onDiscard} />}
      </ActionBar>
      {open !== null && (
        <NumbersSheet
          key={open}
          done={done}
          place={open}
          last={last}
          paces={paces}
          tests={tests}
          onSave={async ({ parts }) => {
            const { meters, pulse } = parts?.[open] ?? {}
            change((run) => addNumbers(run, open, { meters, pulse }))
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </Page>
  )
}
