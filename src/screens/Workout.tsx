import { useMutation, useQuery } from 'convex/react'
import { ChevronLeft, CircleCheck, History, MessageSquareText, Pause, Play, Video } from 'lucide-react'
import { useCallback, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Id } from '../../convex/_generated/dataModel'
import { ENDURANCE } from '../../convex/model/trainings'
import { api } from '../../convex/_generated/api'
import { Back } from '../components/Back'
import { Alert } from '../components/Alert'
import { Button } from '../components/Button'
import { EffortRating } from '../components/EffortRating'
import { InProgress, Skipped } from '../components/ItemMarks'
import { Moving } from '../components/Moving'
import { Peek } from '../components/Peek'
import { ProgressBar } from '../components/ProgressBar'
import { Ruler } from '../components/Ruler'
import { QuestionMark } from '../components/QuestionMark'
import { Sheet } from '../components/Sheet'
import { Warning } from '../components/Warning'
import { Connecting } from '../components/Connecting'
import { Title } from '../components/Title'
import { currentLanguage } from '../i18n'
import { today } from '../lib/dates'
import { startRun } from '../lib/enduranceTimer'
import { formatRatings, useEffortScale } from '../lib/effort'
import { MOVES } from '../lib/moves'
import { KG, LEVEL, REPS, SECONDS } from '../lib/workoutScales'
import { enduranceStart, goBack, goTo, HOME, showsTimer, showsTrainingDone, timerPath, usePath } from '../lib/path'
import {
  aimOf,
  formatSets,
  hasWork,
  itemsOf,
  levelOf,
  nameOf,
  opensTimer,
  weightOf,
  type ClientPage,
  type Exercise,
  type Result,
  type Training,
} from '../lib/progress'
import { TRAINING_COLORS, TRAINING_TINTS } from '../lib/trainingColors'
import { QUANTITY_ICONS, REST_ICON } from '../lib/quantityIcons'
import { forgetDoneDraft, useDoneDraftsEnd } from '../lib/useDoneDraft'
import { useFit } from '../lib/useFit'
import { useGuide } from '../lib/useGuide'
import { useRun } from '../lib/useRun'
import { useSaving } from '../lib/useSaving'
import { useWhileHere } from '../lib/useWhileHere'
import { aimRange, isOutside, startFrom, weightRange, type Range } from '../lib/targets'
import { Comments } from './client/Comments'
import { ExerciseSheet } from './client/ExerciseSheet'
import { Guide } from './client/Guide'
import { RecordingsSheet } from './client/RecordingsSheet'
import { WeekMap } from './client/WeekMap'
import { ResultScreen } from './endurance/ResultScreen'
import { RunScreen, type Saved, type Timer } from './endurance/RunScreen'
import { Runner } from '../components/Runner'
import { SectionCard } from './endurance/SectionCard'
import { TimerScreen } from './endurance/TimerScreen'
import { heldOf, pauseHold, READY_SECONDS, resumeHold, type Hold } from '../lib/hold'
import { restLeftAt, type Rest } from '../lib/rest'
import { playSound, unlockSounds } from '../lib/timerSounds'
import { RestStrip, RestTimer, SetTimer } from './SetTimer'
import { formatClock } from '../lib/endurance'
import { ActionBar } from '../components/ActionBar'
import { BAR_BUTTON } from '../components/classes'

const RestIcon = REST_ICON
const FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action'
/** Beside the exercise's name on its card. */
const CARD_BUTTON = `flex size-11 flex-none cursor-pointer items-center justify-center border-2 border-ink bg-white/70 md:size-12 tight:max-md:size-10 ${FOCUS}`

/** A client doing one of their trainings, card by card. */
export function Workout({ id, clientId }: { id: string; clientId: Id<'users'> }) {
  const { t } = useTranslation()
  const path = usePath()
  const isAboutDone = showsTrainingDone(path)
  // How it went may be asked of a step before, which the address says then.
  const step = isAboutDone ? enduranceStart().step : undefined
  const page = useQuery(api.trainings.ofClient, { clientId, step })
  useDoneDraftsEnd(page)
  const { run, start, change, discard } = useRun(clientId, id)
  const training = page?.trainings.find((each) => each.id === id)
  const isThere = !!training && hasWork(training)
  // Without a connection nobody knows, and then it is.
  const isOpen = !page || opensTimer(page, id)
  // Its result is saved, but it didn't complete the training: the client is told before they go on.
  const [saved, setSaved] = useState<Saved | null>(null)
  // Back from the timer of its endurance, the client goes on after that.
  const [isAfterTimer, setIsAfterTimer] = useState(false)
  const onSaved = (answer: Saved) => (answer.isCompleted ? goTo(HOME, { replace: true }) : setSaved(answer))
  if (saved) {
    return (
      <Said text={t(saved.isGone ? 'endurance.savedGone' : 'endurance.saved')} isStatus>
        <Button look="quiet" onClick={() => goTo(HOME, { replace: true })}>
          {t('workout.home')}
        </Button>
      </Said>
    )
  }
  // The timer goes by what is kept on the device: it needs no connection, and it is there to be
  // finished also when the coach has taken the training out meanwhile.
  if (run && (showsTimer(path) || (page !== undefined && !isThere && !isAboutDone))) {
    return (
      <TimerScreen
        id={id as Id<'trainings'>}
        run={run}
        change={change}
        discard={discard}
        last={training?.endurance?.last ?? null}
        paces={page?.paces}
        tests={page?.tests}
        isThere={isOpen}
        onDiscard={
          isOpen
            ? undefined
            : () => {
                goTo(HOME, { replace: true })
                discard()
              }
        }
        onSaved={onSaved}
        onSectionSaved={() => setIsAfterTimer(true)}
      />
    )
  }
  if (page === undefined) return <Connecting />
  if (!page || !training || !isThere) {
    return (
      <Said text={t('workout.notFound')}>
        <Back onBack={goBack} />
      </Said>
    )
  }
  const { endurance, decision } = training
  const isEndurance = training.kind === 'endurance'
  if (isAboutDone || (isEndurance && endurance?.done && decision?.isSkipped === false)) {
    return <ResultScreen training={training} step={page.shown} paces={page.paces} tests={page.tests} viewer="client" home={HOME} />
  }
  // A completed training opens on the day it was done, for its sets to be corrected.
  const day = decision && !decision.isSkipped ? decision.date : today()
  const { current: here } = page
  const timer: Timer = {
    isOn: run !== null,
    onOpen: () => {
      unlockSounds()
      if (!run) {
        if (!endurance || here === null) return
        const about = { planned: endurance.parts, step: here, date: day, name: training.name, isSection: !isEndurance }
        start(startRun(about, Date.now()))
      }
      goTo(timerPath(id))
    },
    onDiscard: () => discard(),
  }
  if (isEndurance && endurance) {
    return <RunScreen training={training} endurance={endurance} step={here} paces={page.paces} tests={page.tests} timer={timer} onSaved={onSaved} />
  }
  return <Deck page={page} training={training} day={day} timer={timer} isAfterEndurance={isAfterTimer} />
}

/** One sentence in place of the training, and where to go from it. */
function Said({ text, isStatus = false, children }: { text: string; isStatus?: boolean; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 p-6 text-lg md:max-w-xl md:text-2xl">
      <p role={isStatus ? 'status' : undefined}>{text}</p>
      {children}
    </main>
  )
}

/** What to do now, an icon for the sets, one for the weight or the resistance and one for the rest, and below it what was done the round before. */
function Aim({ exercise, last }: { exercise: Exercise; last: Result | undefined }) {
  const { t } = useTranslation()
  const { sets, measure } = exercise
  const isTimed = measure === 'seconds'
  const Sets = QUANTITY_ICONS[measure]
  const Weight = QUANTITY_ICONS.kg
  const Level = QUANTITY_ICONS.level
  const weight = weightOf(exercise)
  const level = levelOf(exercise)
  const icon = 'size-5 flex-none md:size-6'
  const fact = 'flex items-center gap-1.5 md:gap-2'
  return (
    <div className="flex flex-none flex-col gap-2 short:gap-0.5 tight:gap-0.5">
      <p className={`flex flex-wrap items-center ${exercise.rest ? 'gap-x-3 max-md:text-lg' : 'gap-x-5'} gap-y-1 text-xl leading-7 font-extrabold md:gap-x-6 md:text-2xl short:text-lg short:leading-6 tight:text-lg tight:leading-5.5`}>
        <span className={fact}>
          <Sets aria-hidden className={icon} />
          <span>
            <span className="sr-only">{t(isTimed ? 'workout.aimTimed' : 'workout.aim')} </span>
            {sets} × {aimOf(exercise, t(`client.measures.${measure}`))}
          </span>
        </span>
        {weight && (
          <span className={fact}>
            <Weight className={icon} />
            <span>
              <span className="sr-only">{t('workout.weight')} </span>
              {weight}
            </span>
          </span>
        )}
        {level && (
          <span className={fact}>
            <Level className={icon} />
            <span>
              <span className="sr-only">{t('workout.resistanceOf')} </span>
              {t('client.levelOf', { level })}
            </span>
          </span>
        )}
        {!!exercise.rest && (
          <span className={fact}>
            <RestIcon className={icon} />
            <span>
              <span className="sr-only">{t('workout.restOf')} </span>
              {formatClock(exercise.rest)}
            </span>
          </span>
        )}
      </p>
      {last && (
        <p className="flex items-center gap-1.5 border-t-2 border-ink pt-2 md:gap-2 md:text-lg short:border-0 short:pt-0 short:leading-6 tight:border-0 tight:pt-0 tight:leading-5">
          <History aria-hidden className={icon} />
          <strong>
            <span className="sr-only">{t('workout.before')} </span>
            {formatSets(last.sets, measure, currentLanguage())}
          </strong>
        </p>
      )}
    </div>
  )
}

/** The result this round's sets go to: the round's own one, when it is of that day. */
const nowOf = (exercise: Exercise, day: string) => (exercise.done?.date === day ? exercise.done : undefined)
const doneOn = (exercise: Exercise, day: string) => nowOf(exercise, day)?.sets ?? []
/** Nothing is left to do of an exercise that is gone. */
const isDone = (exercise: Exercise, day: string) => !!exercise.missing || doneOn(exercise, day).length >= exercise.sets

/**
 * Whether a card is still to do: not one that was skipped, nor an exercise whose sets were all done
 * earlier in this cycle, on another day.
 */
const isToDo = ({ endurance }: Training, item: Exercise | typeof ENDURANCE, day: string) =>
  item === ENDURANCE
    ? !!endurance && !endurance.done && !endurance.isSkipped
    : !isDone(item, day) && !item.isSkipped && (item.done?.sets.length ?? 0) < item.sets

type TrainingSet = Result['sets'][number]
/** A set without a weight counts as 0. */
const kgOf = ({ kg }: TrainingSet) => kg ?? 0
/** The same on the ruler, which stays empty where the coach gave no weight: there it is optional. */
const kgOnRuler = (set: TrainingSet, weights: Range | undefined) => (weights ? kgOf(set) : (set.kg ?? undefined))

/**
 * The numbers a set's rulers start at: those of the saved set being corrected, or of the one just
 * done. The first set goes by the coach's range, and by the last set of the latest result, however
 * many rounds ago, when every set was done then. Where the coach gave no numbers, a shorter one will do.
 */
function startOf(exercise: Exercise, set: TrainingSet | undefined, latest: Result | undefined) {
  const weights = weightRange(exercise.weight)
  const levels = weightRange(exercise.level)
  if (set) return { amount: set.amount, kg: kgOnRuler(set, weights), level: set.level }
  const aims = aimRange(exercise.target)
  const last = latest?.sets.at(-1)
  const isFull = !!latest && latest.sets.length >= exercise.sets
  return {
    amount: startFrom(aims, isFull || !aims ? last?.amount : undefined),
    kg: startFrom(weights, last && (isFull || !weights) ? kgOnRuler(last, weights) : undefined),
    level: startFrom(levels, isFull || !levels ? last?.level : undefined),
  }
}

/** How many cards come before the summary: the exercises, and the endurance in its place among them. */
const cardsOf = (training: Training) => itemsOf(training).length
const doneCards = ({ exercises, endurance }: Training, day: string) =>
  exercises.filter((each) => isDone(each, day)).length + (endurance?.done ? 1 : 0)

/** The training as a deck: a card for each exercise and one for the endurance, then the summary. */
function Deck({
  page,
  training,
  day,
  timer,
  isAfterEndurance,
}: {
  page: ClientPage
  training: Training
  day: string
  timer: Timer
  /** Whether it opens on what comes after the endurance, not on what was skipped before it. */
  isAfterEndurance: boolean
}) {
  const { t } = useTranslation()
  const { endurance, name, color } = training
  const items = itemsOf(training)
  const all = items.length
  /** The first card still to do from this one on; the summary without any. */
  const toDoFrom = (place: number) => {
    const next = items.findIndex((item, at) => at >= place && isToDo(training, item, day))
    return next === -1 ? all : next
  }
  // Coming back during a training opens the first card still to do, in the order they have by now.
  const [chosen, setChosen] = useState(() => {
    const after = isAfterEndurance ? toDoFrom(items.indexOf(ENDURANCE) + 1) : all
    return after === all ? toDoFrom(0) : after
  })
  // The coach can take exercises out meanwhile.
  const index = Math.min(chosen, all)
  // Whoever left while it was being completed stays where they went.
  const leave = useWhileHere(() => goTo(HOME))
  const item = items[index]
  const exercise = item === ENDURANCE ? undefined : item
  const isOnCard = index < all
  // The endurance has the whole width, for its rulers.
  const isOnSection = item === ENDURANCE
  const afterSection = toDoFrom(index + 1)
  const isEnded = isOver(training, page.current)
  const isInProgress = (each: Exercise) => !isEnded && doneOn(each, day).length > 0 && !isDone(each, day)
  const skipItem = useMutation(api.trainings.skipItem)
  const { save: saveSkip, state: skipState } = useSaving(async (step: string, item: Exercise['id'] | typeof ENDURANCE) => {
    await skipItem({ id: training.id, step, item })
  })
  /** Leaves out what is on this card, or the rest of it, and goes on at once. */
  const skip = (next: number) => {
    setChosen(next)
    if (item && page.current !== null && !isEnded && isToDo(training, item, day)) {
      void saveSkip(page.current, item === ENDURANCE ? item : item.id)
    }
  }

  return (
    // On an exercise the page is as tall as the window and never scrolls; the end can be longer.
    <Moving
      as="main"
      only={MOVES}
      className={`mx-auto flex w-full max-w-[100rem] flex-col gap-2.5 px-6 pt-6 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:gap-8 md:px-12 md:py-6 ${isOnCard ? 'tiny:gap-2 tiny:pt-2 tiny:pb-[max(0.75rem,env(safe-area-inset-bottom))] short:md:gap-4 short:md:py-4 h-[calc(100dvh-theme(--spacing-header)-var(--footer,0px))] flex-none overflow-hidden' : 'flex-1'}`}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 tiny:max-md:[&_h1]:text-2xl short:md:[&_h1]:text-5xl">
          <Title>{name}</Title>
          <p aria-live="polite" className={isOnCard ? 'sr-only' : 'pt-1 text-lg md:text-2xl'}>
            {isOnCard ? t('workout.exercise', { number: index + 1, all }) : t('workout.end')}
          </p>
          {isOnCard && (
            <ProgressBar label={t('workout.progress')} done={doneCards(training, day)} all={all} className="mt-1.5 md:mt-3 tiny:mt-1.5" />
          )}
        </div>
        <Back className="flex-none" onBack={goBack} />
      </div>
      {skipState === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <div className="flex min-h-0 flex-1 flex-col gap-8 lg:flex-row lg:gap-10">
        <nav aria-label={t('workout.exercises')} className={`hidden w-64 flex-none flex-col gap-2 overflow-y-auto ${isOnSection ? '' : 'lg:flex'}`}>
          {items.map((each, position) =>
            each === ENDURANCE ? (
              <button
                key={each}
                type="button"
                onClick={() => setChosen(position)}
                className={`flex min-h-16 cursor-pointer items-center gap-2.5 rounded-2xl px-4 py-3 text-left text-lg font-semibold ${FOCUS} ${endurance?.done ? 'bg-panel' : 'bg-quiet'}`}
              >
                <Runner className="size-6 flex-none" />
                {t('endurance.short')}
                {endurance?.isSkipped && !endurance.done && <Skipped />}
              </button>
            ) : (
              <button
                key={each.id}
                type="button"
                aria-current={position === index ? 'step' : undefined}
                onClick={() => setChosen(position)}
                className={`min-h-16 cursor-pointer rounded-2xl px-4 py-3 text-left ${FOCUS} ${position === index ? TRAINING_COLORS[color] : isDone(each, day) || each.isSkipped ? 'bg-panel' : 'bg-quiet'}`}
              >
                <span className="block text-lg font-semibold wrap-anywhere">{nameOf(each, t)}</span>
                {!each.missing && (
                  <span className="flex items-center gap-2">
                    {t('workout.setsOf', { done: doneOn(each, day).length, all: each.sets })}
                    {each.isSkipped && !isDone(each, day) ? <Skipped /> : isInProgress(each) && <InProgress />}
                  </span>
                )}
              </button>
            ),
          )}
        </nav>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          {exercise ? (
            <Card key={exercise.id} training={training} day={day} index={index} exercise={exercise} onGo={setChosen} onSkip={() => skip(index + 1)} />
          ) : isOnSection && endurance ? (
            <SectionCard
              training={training}
              endurance={endurance}
              day={day}
              step={page.current}
              paces={page.paces}
              tests={page.tests}
              timer={timer}
              onBack={index > 0 ? () => setChosen(index - 1) : undefined}
              isLast={afterSection === all}
              onNext={() => setChosen(afterSection)}
              onSkip={() => skip(afterSection)}
            />
          ) : (
            <Summary training={training} day={day} step={page.current} />
          )}
        </div>
        <div className={isOnSection ? 'hidden' : exercise ? 'hidden overflow-y-auto xl:block' : ''}>
          <WeekMap client={page} isBrief />
        </div>
      </div>
      {!isOnCard && <EndBar training={training} step={page.current} onGo={setChosen} onDone={leave} />}
    </Moving>
  )
}

function Card({
  training,
  day,
  index,
  exercise,
  onGo,
  onSkip,
}: {
  training: Training
  /** The day the sets are for: today, or the day a completed training was done. */
  day: string
  index: number
  exercise: Exercise
  onGo: (index: number) => void
  /** Goes on without the rest of it. */
  onSkip: () => void
}) {
  const { t } = useTranslation()
  const { id: trainingId, color, exercises } = training
  const formId = useId()
  const { box: stack, card: front } = useFit<HTMLDivElement, HTMLElement>()
  const [isOpen, setIsOpen] = useState(false)
  const [isHelping, setIsHelping] = useState(false)
  const [isFilming, setIsFilming] = useState(false)
  const guide = useGuide(exercise)
  const create = useMutation(api.results.create)
  const update = useMutation(api.results.update)
  const language = currentLanguage()
  const scale = useEffortScale()
  const { id, sets, measure, note, results, missing } = exercise
  const now = nowOf(exercise, day)
  // The round before may have been the same day.
  const before = results.findLast((result) => result.id !== now?.id && result.date <= day)
  const done = now?.sets ?? []
  const isFull = isDone(exercise, day)
  const isLast = index === cardsOf(training) - 1
  const at = exercises.findIndex((each) => each.id === exercise.id)
  // The exercises still to do lie under this one, in the order they come after it.
  const pending = [...exercises.slice(at + 1), ...exercises.slice(0, at)].filter((each) => isToDo(training, each, day))
  const under = pending.slice(0, 3).reverse()
  // Every set is saved at once, so nothing is lost when the phone goes back into the pocket.
  // A set already saved can be opened again, to correct a mistake; otherwise the fields are for the next one.
  const [editing, setEditing] = useState<number | null>(null)
  const place = editing ?? done.length
  const fixing = editing === null ? undefined : done[editing]
  const { save, state } = useSaving(async (data: FormData, nextRest: Rest | null) => {
    // A set without a weight is entered as 0 kg, or left empty where it is optional. What the exercise
    // doesn't ask for any more stays on a set that has it.
    const kg = load === 'kg' ? Number(data.get('kg')) || null : (fixing?.kg ?? null)
    const level = Number(data.get('level')) || null
    // Empty when the client gave no answer, which is not a 0.
    const rir = data.get('rir')
    const set = { amount: Number(data.get('amount')), kg, rir: rir ? Number(rir) : null, ...(load === 'level' && { level }) }
    const saved = done.map((each) => ({ ...each, rir: each.rir ?? null }))
    const all = editing === null ? [...saved, set] : saved.map((each, position) => (position === editing ? set : each))
    await (now ? update({ id: now.id, date: now.date, sets: all }) : create({ exerciseId: id, date: day, sets: all }))
    if (editing !== null) closeFixing()
    else if (nextRest) setRest(nextRest)
  })
  // The same set in the round before, marked on the rulers to go by.
  const last = before?.sets[place] ?? before?.sets.at(-1)
  const { amount: startAmount, kg: startKg, level: startLevel } = startOf(exercise, fixing ?? done.at(-1), before)
  const aims = aimRange(exercise.target)
  const load = exercise.load ?? 'kg'
  const weights = load === 'kg' ? weightRange(exercise.weight) : undefined
  const levels = load === 'level' ? weightRange(exercise.level) : undefined
  /** A rest comes after every set but the last. */
  const hasRest = !!exercise.rest && editing === null && done.length + 1 < sets
  const [given, setRest] = useState<Rest | null>(null)
  // The coach can take sets out meanwhile.
  const rest = isFull ? null : given
  const isWriting = editing !== null || !isFull
  // A set is saved only with both numbers, or without the weight where the coach gave none; skipping needs neither.
  const form = useRef<HTMLFormElement>(null)
  const [isFilled, setIsFilled] = useState(false)
  const [isTimeSet, setIsTimeSet] = useState(startAmount !== undefined)
  const check = useCallback(() => {
    setIsFilled(form.current?.checkValidity() ?? false)
    setIsTimeSet(form.current?.querySelector<HTMLInputElement>('[name=amount]')?.checkValidity() ?? false)
  }, [])
  /** The timer of a timed set, while it is on. */
  const [hold, setHold] = useState<Hold | null>(null)
  // What the timer measured goes on the ruler, for this set only.
  const [held, setHeld] = useState<{ round: number; place: number; seconds: number } | null>(null)
  /** What the timer of a set was set to, however long it then ran: the next one takes as long. */
  const [timed, setTimed] = useState<{ place: number; seconds: number } | null>(null)
  const startHold = () => {
    const seconds = Number(form.current && new FormData(form.current).get('amount'))
    if (!seconds) return
    unlockSounds()
    setTimed({ place, seconds })
    setHold({ seconds, heldMs: 0, tappedAt: Date.now() })
  }
  /** Ends the rest. A timed set begins at once: the rest was the time to get ready. */
  const startNext = () => {
    const seconds = rest?.next
    setRest(null)
    playSound('start')
    if (seconds === undefined) return
    const next = done.length
    setTimed({ place: next, seconds })
    setHeld({ round: (held?.round ?? 0) + 1, place: next, seconds })
    setHold({ seconds, heldMs: 0, tappedAt: Date.now() - READY_SECONDS * 1000 })
  }
  /** Whether a set was opened to be corrected while the rest was still on: the next set then waits for it. */
  const [isAwaited, setIsAwaited] = useState(false)
  const openFixing = (position: number) => {
    if (editing === null) setIsAwaited(!!rest && restLeftAt(rest, Date.now()) > 0)
    setEditing(position)
  }
  const closeFixing = useWhileHere(() => {
    setEditing(null)
    if (isAwaited && rest && restLeftAt(rest, Date.now()) === 0) startNext()
  })
  const endHold = () => {
    if (!hold) return
    const seconds = heldOf(hold, Date.now())
    if (seconds !== null) setHeld({ round: (held?.round ?? 0) + 1, place, seconds })
    setHold(null)
  }

  return (
    <Moving only={MOVES} className="flex min-h-0 flex-1 flex-col gap-3 md:gap-4 tiny:gap-2.5">
      {/* As tall as the screen allows, down to the buttons. */}
      <div ref={stack} className="flex min-h-0 flex-1 flex-col motion-safe:animate-card">
        {under.map((each, place) => {
          const inset = ['mx-2', 'mx-4', 'mx-6'][under.length - 1 - place]
          const isNear = place === under.length - 1
          const tint = TRAINING_TINTS[color][isNear ? 'near' : 'far']
          return (
            <Peek
              key={each.id}
              name={nameOf(each, t)}
              className={`${inset} ${place > 0 ? '-mt-3' : ''} ${isNear ? 'in-data-[fit~=near]:mt-0 alone:hidden' : 'in-data-[fit~=near]:hidden'} ${tint}`}
            />
          )
        })}
        <article
          ref={front}
          // Only on a very short screen does the card scroll inside, never the page.
          className={`relative flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto slab p-4 pb-2.5 short:gap-2 short:p-3 md:gap-3 md:p-6 short:md:gap-2.5 short:md:px-6 short:md:py-4 tight:max-md:gap-1.5 tight:max-md:px-2.5 tight:max-md:py-2 tight:md:gap-2 tight:md:px-6 tight:md:py-3 alone:max-md:gap-1 ${under.length > 0 ? '-mt-3 alone:mt-0' : ''} ${TRAINING_COLORS[color]}`}
        >
          {/* At the very smallest sizes a long name goes on under the buttons, in the whole width. */}
          <div className="relative flex items-start justify-between gap-1 md:gap-3 alone:max-md:min-h-10 alone:max-md:flex-none">
            <div className="min-w-0 alone:max-md:before:float-right alone:max-md:before:h-10 alone:max-md:before:w-23 alone:max-md:before:content-[''] text-2xl leading-tight md:text-4xl short:md:text-3xl tight:max-md:text-xl tight:max-md:leading-6 tight:md:text-3xl alone:max-md:text-lg alone:max-md:leading-5.5 alone:md:text-2xl alone:md:leading-7">
              <h2 className="inline font-extrabold tracking-tight wrap-anywhere">{nameOf(exercise, t)}</h2>
              {guide && (
                <QuestionMark
                  label={t('library.howTo')}
                  onClick={() => setIsHelping(true)}
                  className="-my-2 -mr-2.5 -ml-1.5 md:my-0 md:mr-0 md:ml-0 short:md:-my-1 tight:-my-2.5"
                />
              )}
            </div>
            <div className="flex flex-none gap-2 alone:max-md:absolute alone:max-md:top-0 alone:max-md:right-0">
              <button
                type="button"
                aria-label={t('recordings.title')}
                title={t('recordings.title')}
                onClick={() => setIsFilming(true)}
                className={CARD_BUTTON}
              >
                <Video aria-hidden className="size-5 md:size-6" />
              </button>
              <button
                type="button"
                aria-label={t('workout.details')}
                title={t('workout.details')}
                onClick={() => setIsOpen(true)}
                className={CARD_BUTTON}
              >
                <MessageSquareText aria-hidden className="size-5 md:size-6" />
              </button>
            </div>
          </div>
          {missing ? (
            <p className="text-lg md:text-xl">{t(`client.missingText.${missing}`)}</p>
          ) : (
            <>
              <Aim exercise={exercise} last={isFull ? undefined : before} />
              {/* The whole note is in the details; here only its start, so the card fits. */}
              {note && (
                <p className="flex-none border-2 border-ink bg-white/60 px-3 py-2 short:py-0.5 md:text-lg tight:py-0 tight:max-md:px-2 tight:max-md:text-sm tight:md:text-base">
                  <span className="line-clamp-2 whitespace-pre-wrap wrap-anywhere short:line-clamp-1 tight:line-clamp-1">{note}</span>
                </p>
              )}
              <ol aria-label={t('client.sets')} className="grid grid-cols-3 gap-2">
                {Array.from({ length: Math.max(sets, done.length) }, (_, position) => {
                  const set = done[position]
                  const text = set ? formatSets([{ ...set, level: undefined }], measure, language) : t('client.set', { number: position + 1 })
                  const level = set?.level === undefined ? '' : t('client.levelOf', { level: set.level })
                  const rating = [level, set && formatRatings([set], scale, language)].filter(Boolean).join(' · ')
                  const isOff = !!set && (isOutside(aims, set.amount) || isOutside(weights, kgOf(set)) || (set.level !== undefined && isOutside(levels, set.level)))
                  const isHere = isWriting && position === place
                  const look = isHere
                    ? 'border-2 border-ink bg-signal text-ink'
                    : set
                      ? 'border-2 border-ink bg-ink text-white'
                      : 'border-2 border-ink bg-white'
                  const box = `relative flex min-h-12 w-full items-center justify-center gap-1 rounded-2xl px-1 text-center font-bold md:min-h-14 md:text-xl short:min-h-10 short:md:text-lg tight:min-h-9 tight:md:min-h-11 tight:md:text-lg tight:max-md:text-[0.9375rem] ${look}`
                  // A saved set opens to be corrected; the next one goes back to it.
                  const opens = set ? position : position === done.length && editing !== null ? null : undefined
                  return (
                    <li key={position} className="flex">
                      {opens === undefined ? (
                        <span className={box}>{text}</span>
                      ) : (
                        <button
                          type="button"
                          aria-current={isHere ? 'step' : undefined}
                          aria-label={set ? t('workout.changeSet', { number: position + 1, set: [text, rating, isOff && t('workout.outside')].filter(Boolean).join(', ') }) : undefined}
                          title={isOff ? t('workout.outside') : undefined}
                          onClick={() => {
                            unlockSounds()
                            setHold(null)
                            setHeld(null)
                            if (opens === null || opens === editing) closeFixing()
                            else openFixing(opens)
                          }}
                          className={`${box} cursor-pointer ${FOCUS}`}
                        >
                          {/* On the corner on a phone, where the tile has no room to spare. */}
                          {isOff && <Warning className="size-4.5 max-md:absolute max-md:-top-2.5 max-md:-left-2.5 md:size-6" />}
                          {rating ? (
                            <span className="flex flex-col leading-5 md:leading-6 short:leading-4.5 tight:leading-4">
                              {text}
                              <span className="text-xs font-semibold md:text-base md:leading-5 short:leading-3.5 short:md:text-sm tight:leading-3.5 tight:md:text-sm">{rating}</span>
                            </span>
                          ) : (
                            text
                          )}
                        </button>
                      )}
                    </li>
                  )
                })}
              </ol>
              {/* The timer lies over the rulers, which keep their place and what was set, so the card stays as it is. */}
              {isWriting && rest && editing !== null && <RestStrip rest={rest} />}
              {isWriting && (
                <div className="grid flex-1 *:col-start-1 *:row-start-1">
                  {rest && !hold && editing === null && (
                    <div className="flex min-h-0 flex-col">
                      <RestTimer
                        rest={rest}
                        next={t(measure === 'seconds' ? 'workout.thenTimedSet' : 'workout.thenSet', { number: done.length + 1, time: formatClock(rest.next ?? 0) })}
                        onOver={startNext}
                      />
                    </div>
                  )}
                  {hold && (
                    <div className="flex min-h-0 flex-col">
                      <SetTimer hold={hold} onEnd={endHold} />
                    </div>
                  )}
                  <form
                    ref={form}
                    id={formId}
                    className={`self-end ${hold || (rest && editing === null) ? 'invisible' : ''}`}
                    onSubmit={(event) => {
                      event.preventDefault()
                      const data = new FormData(event.currentTarget)
                      unlockSounds()
                      // From the tap, however long the saving takes.
                      const next = timed?.place === place ? timed.seconds : Number(data.get('amount'))
                      const begun = { seconds: exercise.rest ?? 0, startedAt: Date.now(), ...(measure === 'seconds' && { next }) }
                      void save(data, hasRest ? begun : null)
                    }}
                  >
                    {/* A saved set, or another one opened, brings fresh fields. */}
                    <div key={`${place}:${done.length}`} className={`grid gap-2 ${measure === 'seconds' ? 'tight:gap-1 tight:md:grid-cols-2 tight:md:gap-4' : load === 'none' ? '' : 'md:grid-cols-2 md:gap-4 tight:max-md:gap-1'}`}>
                      <div className="flex items-end gap-2 *:first:min-w-0 *:first:flex-1">
                        <Ruler
                          name="amount"
                          label={t(`client.quantities.${measure}`)}
                          icon={QUANTITY_ICONS[measure]}
                          unit={t(`workout.units.${measure}`)}
                          rulerLabel={t('workout.ruler', { what: t(`client.quantities.${measure}`) })}
                          scale={measure === 'seconds' ? SECONDS : REPS}
                          start={held?.place === place ? held.seconds : startAmount}
                          round={held?.place === place ? held.round : 0}
                          last={last?.amount}
                          lastLabel={t('workout.lastTime')}
                          range={aims}
                          outsideLabel={t('workout.outside')}
                          rest={measure === 'seconds' ? 30 : 10}
                          isWhole
                          onChange={check}
                        />
                        {measure === 'seconds' && (
                          <button
                            type="button"
                            aria-label={t('workout.startTimer')}
                            title={t('workout.startTimer')}
                            disabled={!isTimeSet}
                            onClick={startHold}
                            className={`flex h-16 w-16 flex-none cursor-pointer flex-col items-center justify-center gap-0.5 bg-ink text-sm leading-4 font-bold text-white disabled:cursor-default disabled:opacity-60 md:w-auto md:flex-row md:gap-2 md:px-5 md:text-lg tight:md:w-16 tight:md:flex-col tight:md:gap-0.5 tight:md:px-0 tight:md:text-sm tiny:h-15 tight:max-md:h-12.5 alone:max-md:h-12 ${FOCUS}`}
                          >
                            <Play aria-hidden className="size-6 flex-none fill-current tight:max-md:size-5" />
                            {t('workout.startTimerShort')}
                          </button>
                        )}
                      </div>
                      {load === 'level' && (
                        <Ruler
                          name="level"
                          label={t('client.loads.level')}
                          icon={QUANTITY_ICONS.level}
                          unit=""
                          rulerLabel={t('workout.ruler', { what: t('client.loads.level') })}
                          scale={LEVEL}
                          start={startLevel}
                          last={last?.level}
                          lastLabel={t('workout.lastTime')}
                          range={levels}
                          outsideLabel={t('workout.outside')}
                          rest={5}
                          precision={1}
                          isOptional={!levels}
                          onChange={check}
                        />
                      )}
                      {load === 'kg' && (
                        <Ruler
                          name="kg"
                          label={t('client.weight')}
                          icon={QUANTITY_ICONS.kg}
                          unit="kg"
                          rulerLabel={t('workout.ruler', { what: t('client.weight') })}
                          scale={KG}
                          start={startKg}
                          last={last && kgOnRuler(last, weights)}
                          lastLabel={t('workout.lastTime')}
                          range={weights}
                          outsideLabel={t('workout.outside')}
                          rest={0}
                          isOptional={!weights}
                          onChange={check}
                        />
                      )}
                    </div>
                    {/* Only for screen readers: the empty field and the button that is off say it on the screen. */}
                    <p aria-live="polite" className="sr-only">
                      {load === 'none'
                        ? !isFilled && t(`workout.fillOnly.${measure}`)
                        : load === 'level'
                          ? t(isFilled ? 'workout.levelOptional' : levels ? 'workout.fillLevel' : `workout.fillOnly.${measure}`)
                          : isFilled
                            ? t(weights ? 'workout.noWeight' : 'workout.weightOptional')
                            : t(weights ? 'workout.fillSet' : `workout.fillAmount.${measure}`)}
                    </p>
                    <EffortRating key={`rating:${place}:${done.length}`} name="rir" exercise={exercise} start={fixing?.rir} />
                  </form>
                </div>
              )}
            </>
          )}
        </article>
      </div>
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      {/* Within reach of the thumb however long the card is. */}
      <div className="flex flex-none gap-3 tiny:max-md:[&>button]:min-h-12 short:md:[&>button]:min-h-14">
        {index > 0 && !hold && (
          <Button look="quiet" aria-label={t('workout.previous')} className="flex-none px-4!" onClick={() => onGo(index - 1)}>
            <ChevronLeft aria-hidden className="size-6" />
          </Button>
        )}
        {hold ? (
          <>
            <Button
              look="quiet"
              className="flex flex-1 items-center justify-center gap-2.5 px-3!"
              onClick={() => {
                unlockSounds()
                setHold(hold.tappedAt === null ? resumeHold(hold, Date.now()) : pauseHold(hold, Date.now()))
              }}
            >
              {hold.tappedAt === null ? <Play aria-hidden className="size-5" /> : <Pause aria-hidden className="size-5" />}
              {t(hold.tappedAt === null ? 'endurance.resume' : 'endurance.pause')}
            </Button>
            <Button look="quiet" className="flex-1 px-3!" onClick={endHold}>
              {t('workout.stopTimer')}
            </Button>
          </>
        ) : editing !== null ? (
          <>
            <Button look="quiet" className="flex-1 px-3!" onClick={closeFixing}>
              {t('client.cancel')}
            </Button>
            <Button type="submit" form={formId} look="action" className="flex-2 px-3!" disabled={state === 'saving' || !isFilled}>
              {t('workout.saveChange', { number: editing + 1 })}
            </Button>
          </>
        ) : rest ? (
          <>
            <Button look="quiet" className="flex-1 px-3!" onClick={onSkip}>
              {t('workout.skip')}
            </Button>
            <Button
              look="action"
              className="flex flex-2 items-center justify-center gap-2.5 px-3!"
              onClick={() => {
                unlockSounds()
                startNext()
              }}
            >
              <Play aria-hidden className="size-5 fill-current max-[22rem]:hidden" />
              {t('workout.startSet', { number: done.length + 1 })}
            </Button>
          </>
        ) : isFull ? (
          <Button look="action" className="flex-1" onClick={() => onGo(index + 1)}>
            {t(isLast ? 'workout.finish' : 'workout.next')}
          </Button>
        ) : (
          <>
            <Button look="quiet" className="flex-1 px-3!" onClick={onSkip}>
              {t('workout.skip')}
            </Button>
            <Button type="submit" form={formId} look="action" className="flex-2 px-3!" disabled={state === 'saving' || !isFilled}>
              {hasRest ? (
                <span className="flex items-center justify-center gap-2.5">
                  <RestIcon aria-hidden className="size-5 max-[22rem]:hidden" />
                  {t('workout.rest')}
                </span>
              ) : (
                t('workout.saveSet', { number: done.length + 1 })
              )}
            </Button>
          </>
        )}
      </div>
      {/* Over the card, so that the numbers being entered stay. */}
      {isHelping && guide && (
        <Sheet title={nameOf(exercise, t)} onClose={() => setIsHelping(false)}>
          <Guide {...guide} />
        </Sheet>
      )}
      {isOpen && (
        <ExerciseSheet trainingId={trainingId} exercise={exercise} viewer="client" onClose={() => setIsOpen(false)} />
      )}
      {isFilming && (
        <RecordingsSheet
          exerciseId={id}
          name={nameOf(exercise, t)}
          canSend={!missing}
          onClose={() => setIsFilming(false)}
        />
      )}
    </Moving>
  )
}

/** After the last card: what was done, a word to the coach, and the client's say that this is it. */
function Summary({ training, step, day }: { training: Training; day: string; step: string | null }) {
  const { t } = useTranslation()
  const { id } = training
  const isCompleted = isOver(training, step)
  const exercises = training.exercises.filter(({ missing }) => !missing)
  const sum = (count: (exercise: Exercise) => number) => exercises.reduce((total, each) => total + count(each), 0)
  const counts = [
    {
      label: t('client.setsDone'),
      done: sum((each) => Math.min(doneOn(each, day).length, each.sets)),
      all: sum(({ sets }) => sets),
    },
    {
      label: t('workout.exercisesDone'),
      done: exercises.filter((each) => isDone(each, day)).length + (training.endurance?.done ? 1 : 0),
      all: exercises.length + (training.endurance ? 1 : 0),
    },
  ]
  return (
    <div className="flex flex-col gap-8">
      <dl className="grid max-w-3xl grid-cols-2 gap-3">
        {counts.map(({ label, done, all }) => (
          <div key={label} className="flex flex-col-reverse justify-end rounded-2xl bg-panel p-4">
            <dt>{label}</dt>
            <dd className="text-2xl font-extrabold md:text-3xl">{t('client.ofAll', { done, all })}</dd>
          </div>
        ))}
      </dl>
      <Comments trainingId={id} viewer="client" />
      {isCompleted ? (
        <p role="status" className="flex items-center gap-3 text-xl font-bold md:text-2xl">
          <CircleCheck aria-hidden className="size-7 flex-none text-action" />
          {t('workout.completed')}
        </p>
      ) : (
        <p className="max-w-3xl text-lg md:text-xl">{t('workout.completeHint')}</p>
      )}
    </div>
  )
}

/** Nothing is left to complete once the training is completed, or the cycle is over. */
const isOver = ({ decision }: Training, step: string | null) => step === null || decision?.isSkipped === false

/** The end card's buttons, in the bar at the bottom: complete the training, or go back a card. */
function EndBar({
  training,
  step,
  onGo,
  onDone,
}: {
  training: Training
  step: string | null
  onGo: (index: number) => void
  /** Once it is completed. */
  onDone: () => void
}) {
  const { t } = useTranslation()
  const isCompleted = isOver(training, step)
  const complete = useMutation(api.trainings.complete)
  const { save: finish, state } = useSaving(async () => {
    if (step !== null) {
      await complete({ id: training.id, step, date: today() })
      // Without the endurance, when its numbers are still there.
      forgetDoneDraft(training.id, step)
    }
    onDone()
  })
  return (
    <>
      {/* The gap above belongs to what comes and goes. */}
      <Moving className="-mt-2.5 md:-mt-8">
        {state === 'failed' && (
          <div className="pt-2.5 md:pt-8">
            <Alert>{t('client.failed')}</Alert>
          </div>
        )}
      </Moving>
      <ActionBar label={t('workout.actions')}>
        <Button look="quiet" className={`flex-1 md:flex-none ${BAR_BUTTON}`} onClick={() => onGo(cardsOf(training) - 1)}>
          {t('workout.previous')}
        </Button>
        {isCompleted ? (
          <Button look="action" className={`flex-1 md:flex-none ${BAR_BUTTON}`} onClick={() => goTo(HOME)}>
            {t('workout.home')}
          </Button>
        ) : (
          <Button look="action" className={`flex-1 md:flex-none ${BAR_BUTTON}`} disabled={state === 'saving'} onClick={() => void finish()}>
            {t('workout.complete')}
          </Button>
        )}
      </ActionBar>
    </>
  )
}
