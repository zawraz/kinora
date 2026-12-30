import { useMutation } from 'convex/react'
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Id } from '../../../convex/_generated/dataModel'
import type { Role } from '../../../convex/model/roles'
import { MAX_TRAININGS } from '../../../convex/model/trainings'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { Runner } from '../../components/Runner'
import { Sheet } from '../../components/Sheet'
import { hasTrainings, isPrepared, isUnsaved, type PlanView } from '../../lib/plan'
import { hasWork, isStartedOn, type Training } from '../../lib/progress'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'
import { CalendarDays, CircleCheck, CircleSlash } from 'lucide-react'
import { currentLanguage } from '../../i18n'
import { formatDay, today } from '../../lib/dates'
import { endurancePath, goTo, trainingDonePath, trainingPath } from '../../lib/path'
import { Comments } from './Comments'
import { CycleBar } from './CycleBar'
import { Deck, type DeckCard } from './Deck'
import { SeeSummary, type Summary } from './RoundVolume'
import { SkipTraining } from './SkipTraining'
import { ExerciseSheet, NewExerciseSheet } from './ExerciseSheet'
import { StepPicker } from './StepPicker'
import { TrainingCard } from './TrainingCard'
import { NewTrainingSheet, TrainingSheet } from './TrainingSheet'
import { BAR_BUTTON } from '../../components/classes'

/** What is open over the page. Ids only: what they name comes from the page's live data. */
export type Open =
  | { kind: 'exercise'; id: Id<'exercises'>; at?: 'recordings' | 'comments' }
  | { kind: 'newExercise'; trainingId: Id<'trainings'> }
  | { kind: 'training'; id: Id<'trainings'> }
  | { kind: 'newTraining' }
  | { kind: 'comments'; id: Id<'trainings'> }

/** What is open at first, by the address: an exercise at its recordings or comments, or the comments on a training. */
export type First = { at: 'recordings'; exerciseId: string } | { at: 'comments'; trainingId: string; exerciseId: string | null }

/** Nothing when it isn't in the step shown. */
function openFirst({ trainings }: PlanView, first: First): Open | null {
  const exercise = trainings.flatMap(({ exercises }) => exercises).find(({ id }) => id === first.exerciseId)
  if (exercise) return { kind: 'exercise', id: exercise.id, at: first.at }
  const training = first.at === 'comments' && !first.exerciseId && trainings.find(({ id }) => id === first.trainingId)
  return training ? { kind: 'comments', id: training.id } : null
}

export type Heading = { title: string; action?: ReactNode }

/** A plan's cycle and trainings. The coach changes them here, the client starts one. */
export function TrainingList({
  plan,
  onShow,
  heading,
  deck,
  bar,
  first,
  onFirstClosed,
}: {
  plan: PlanView
  /** Shows another step of the plan. */
  onShow: (step: string) => void
  /** What the list is called, with a button beside it. Without one it is only "Trainings", hidden above a deck. */
  heading?: Heading
  /** On a phone: the trainings as a deck to swipe through, ending with the week's card. */
  deck?: { week: ReactNode; summary: Summary | null }
  /** The screen's bar of buttons, given the button that adds a training (if one can be added), to put among them. */
  bar?: (addTraining: ReactNode) => ReactNode
  first?: First
  onFirstClosed?: () => void
}) {
  const { t } = useTranslation()
  const [openAtFirst] = useState(() => first && openFirst(plan, first))
  const [open, setOpen] = useState<Open | null>(openAtFirst ?? null)
  const latest = useRef(open)
  useLayoutEffect(() => {
    latest.current = open
  }, [open])
  // Here, as what is removed takes its sheet along, maybe before the answer comes. One opened since stays.
  const close = useWhileHere((closed: Open) => {
    if (latest.current !== closed) return
    setOpen(null)
    if (closed === openAtFirst) onFirstClosed?.()
  })
  const { cycle, steps, trainings, viewer, current, shown } = plan
  const isPeriodized = cycle.kind === 'periodized'
  const place = steps.findIndex(({ key }) => key === shown)
  const isPast = isPeriodized && !!steps[place]?.finishedOn
  const step = current === shown ? current : null
  const card = (training: Training) => (
    <TrainingCard
      key={training.id}
      training={training}
      viewer={viewer}
      step={step}
      isPrepared={isPrepared(plan)}
      inDeck={!!deck}
      onOpen={setOpen}
      onEndurance={(isDone) => 
        goTo(
          viewer === 'client' ? trainingDonePath(training.id, shown) : endurancePath(plan.of, { step: shown }, { id: training.id, isDone }),
        )
      }
    />
  )

  const addTraining = viewer === 'coach' && !isPast && trainings.filter(({ mark }) => mark !== 'removed').length < MAX_TRAININGS && (
    <Button
      look={isPrepared(plan) || isUnsaved(plan) || (isPeriodized && trainings.length === 0) ? 'quiet' : 'action'}
      className={bar ? `flex-1 md:flex-none ${BAR_BUTTON}` : 'md:self-start'}
      onClick={() => setOpen({ kind: 'newTraining' })}
    >
      {t('client.addTraining')}
    </Button>
  )

  return (
    <section className="flex min-w-0 flex-1 flex-col gap-4">
      {heading ? (
        <div className="flex items-center justify-between gap-4">
          <h2 className="min-w-0 text-2xl font-bold md:text-3xl">{heading.title}</h2>
          {heading.action}
        </div>
      ) : (
        <h2 className={deck ? 'sr-only' : 'text-2xl font-bold md:text-3xl'}>{t('client.trainings')}</h2>
      )}
      {(hasTrainings(plan) || isPrepared(plan)) && <CycleBar plan={plan} isCompact={!!deck} />}
      <StepPicker plan={plan} onShow={onShow} />
      {trainings.length === 0 && (
        <p className="slab bg-card-a p-6 text-lg md:p-10 md:text-2xl">
          {t(!isPeriodized ? 'client.noTrainings' : viewer === 'coach' ? 'cycle.emptyWeek' : 'cycle.emptyWeekForClient')}
        </p>
      )}
      {viewer === 'coach' && isPeriodized && trainings.length === 0 && !isPast && !!steps[place - 1]?.trainings && (
        <CopyPrevious plan={plan} />
      )}
      {deck ? (
        <TrainingDeck plan={plan} step={step} deck={deck} card={card} first={first?.exerciseId ?? (first?.at === 'comments' ? first.trainingId : undefined)} />
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-[repeat(auto-fill,minmax(min(100%,22rem),1fr))]">
          {trainings.map(card)}
        </div>
      )}
      {bar ? bar(addTraining) : addTraining}
      {open && (
        <OpenSheet
          plan={plan}
          open={open}
          onClose={() => close(open)}
        />
      )}
    </section>
  )
}

/**
 * The trainings as a deck, opening on the next one to do, or on the summary of a round the client has
 * just finished. The client's start and skip buttons are in its footer.
 */
function TrainingDeck({
  plan,
  step,
  deck: { week, summary },
  card,
  first,
}: {
  plan: PlanView
  step: string | null
  deck: { week: ReactNode; summary: Summary | null }
  card: (training: Training) => ReactNode
  /** A training, or an exercise in it, that it opens on instead, and stays on when this is gone. */
  first?: string
}) {
  const { t } = useTranslation()
  const { trainings, viewer } = plan
  const next = step === null ? -1 : trainings.findIndex(({ decision, mark }) => !decision && mark !== 'removed')
  const cards: DeckCard[] = [
    ...trainings.map((training, index) => ({
      key: training.id,
      short: training.kind === 'endurance' ? <Runner className="size-5 flex-none" /> : String.fromCharCode(65 + index),
      name: training.name,
      isShortOnly: training.kind === 'endurance',
      isDone: !!training.decision && !training.decision.isSkipped,
      content: card(training),
    })),
    {
      key: summary ? `summary-${summary.id}` : 'week',
      short: <CalendarDays aria-hidden className="size-5 flex-none" />,
      name: summary ? t(`summary.title.${summary.kind}`, { number: summary.number, all: summary.all }) : t('client.thisWeek'),
      isDone: false,
      content: week,
    },
  ]
  const [wantedId] = useState(first)
  const wanted =
    wantedId === undefined ? -1 : trainings.findIndex(({ id, exercises }) => id === wantedId || exercises.some((each) => each.id === wantedId))
  const start = wanted !== -1 ? wanted : summary ? trainings.length : Math.max(next, 0)
  const isClient = viewer === 'client' && !isPrepared(plan)
  const footer = (place: number) => {
    const training = trainings[place]
    if (training) return hasActions(training, step) && <TrainingActions training={training} step={step} />
    if (summary) return <SeeSummary summary={summary} className="flex-1" />
    const coming = trainings[next]
    return coming && hasActions(coming, step) && <TrainingActions training={coming} step={step} isNamed />
  }
  return <Deck label={t('client.trainings')} cards={cards} start={start} isLow={!isClient} isWhole={isUnsaved(plan)} footer={isClient ? footer : undefined} />
}

/** Whether the footer has anything to say about a training. */
const hasActions = (training: Training, step: string | null) =>
  training.decision ? !training.decision.isSkipped || step === null || hasWork(training) : step !== null && hasWork(training)

/** What the client can do with a training from the deck's footer, or when they did it. */
function TrainingActions({ training, step, isNamed = false }: { training: Training; step: string | null; isNamed?: boolean }) {
  const { t } = useTranslation()
  const { id, name, decision } = training
  if (decision && (!decision.isSkipped || step === null)) {
    const Icon = decision.isSkipped ? CircleSlash : CircleCheck
    // Results are corrected from each exercise's sheet.
    return (
      <p className="flex min-h-14 flex-[2_1_auto] items-center gap-2 text-lg font-bold">
        <Icon aria-hidden className="size-6 flex-none" />
        {t(decision.isSkipped ? 'client.skippedOn' : 'client.completedOn', {
          day: formatDay(decision.date, currentLanguage()),
        })}
      </p>
    )
  }
  if (step === null || !hasWork(training)) return null
  const isStarted = isStartedOn(training, today())
  return (
    <>
      <Button look="action" className="flex-[2_1_auto]" onClick={() => goTo(trainingPath(id))}>
        {isNamed ? t('client.startNamed', { name }) : t(isStarted ? 'workout.resume' : 'workout.start')}
      </Button>
      {/* From the week's card it is not clear which training a skip would be for. */}
      {!decision && !isNamed && <SkipTraining id={id} step={step} />}
    </>
  )
}

/** Fills an empty week with the trainings of the one before it, to change from there. */
function CopyPrevious({ plan: { of, shown } }: { plan: PlanView }) {
  const { t } = useTranslation()
  const copy = useMutation(api.trainings.copyPrevious)
  const { save, state } = useSaving(async () => void (await copy({ plan: of, step: shown })))
  return (
    <>
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <Button look="action" className="md:self-start" disabled={state === 'saving'} onClick={() => void save()}>
        {t('cycle.copyPrevious')}
      </Button>
    </>
  )
}

/** The open sheet; nothing when what it was about is gone. `onClose` may come after that, or when another one is open. */
export function OpenSheet({ plan, open, onClose }: { plan: PlanView; open: Open; onClose: () => void }) {
  const { trainings, viewer } = plan
  switch (open.kind) {
    case 'exercise': {
      const training = trainings.find(({ exercises }) => exercises.some(({ id }) => id === open.id))
      const exercise = training?.exercises.find(({ id }) => id === open.id)
      return training && exercise ? (
        <ExerciseSheet
          trainingId={training.id}
          exercise={exercise}
          viewer={viewer}
          // Nothing has been done of one that waits to be saved, either.
          isPrepared={isPrepared(plan) || exercise.mark === 'added'}
          isRemoved={exercise.mark === 'removed' || training.mark === 'removed'}
          at={open.at}
          onClose={onClose}
        />
      ) : null
    }
    case 'newExercise':
      return <NewExerciseSheet trainingId={open.trainingId} onClose={onClose} />
    case 'training': {
      const training = trainings.find(({ id }) => id === open.id)
      return training ? <TrainingSheet training={training} onClose={onClose} /> : null
    }
    case 'newTraining':
      return <NewTrainingSheet plan={plan} onClose={onClose} />
    case 'comments': {
      const training = trainings.find(({ id }) => id === open.id)
      return training ? <CommentsSheet training={training} viewer={viewer} onClose={onClose} /> : null
    }
  }
}

function CommentsSheet({ training, viewer, onClose }: { training: Training; viewer: Role; onClose: () => void }) {
  const [isWriting, setIsWriting] = useState(false)
  return (
    <Sheet title={training.name} keepOpen={isWriting} onClose={onClose}>
      <Comments trainingId={training.id} viewer={viewer} onWriting={setIsWriting} />
    </Sheet>
  )
}
