import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useMutation } from 'convex/react'
import { Check, CircleCheck, CircleSlash, GripVertical, History, MessageCircle, Pencil, Play, SkipForward, Video } from 'lucide-react'
import { useEffect, useState, type ReactNode, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Role } from '../../../convex/model/roles'
import { ENDURANCE, MAX_EXERCISES } from '../../../convex/model/trainings'
import { Alert } from '../../components/Alert'
import { Badge } from '../../components/Badge'
import { Button } from '../../components/Button'
import { InProgress, Skipped } from '../../components/ItemMarks'
import { Leaving } from '../../components/Leaving'
import { Mark } from '../../components/Mark'
import { MovableList } from '../../components/MovableList'
import { Moving } from '../../components/Moving'
import { ProgressChart } from '../../components/ProgressChart'
import { Fact, QuantityName, SetsDone } from '../../components/Quantity'
import { Runner } from '../../components/Runner'
import { ADD_BUTTON } from '../../components/classes'
import { currentLanguage } from '../../i18n'
import { forgetFailed, useAdding } from '../../lib/adding'
import { formatDay, today } from '../../lib/dates'
import { MOVES } from '../../lib/moves'
import { goTo, trainingPath } from '../../lib/path'
import { QUANTITY_ICONS } from '../../lib/quantityIcons'
import { useSaving } from '../../lib/useSaving'
import {
  aimOf,
  changeOf,
  formatSets,
  hasWork,
  isStartedOn,
  itemsOf,
  nameOf,
  pointsOf,
  quantitiesOf,
  weightOf,
  type Exercise,
  type Training,
} from '../../lib/progress'
import { TRAINING_COLORS } from '../../lib/trainingColors'
import { EnduranceBox } from '../endurance/EnduranceBox'
import type { Open } from './TrainingList'
import { SkipTraining } from './SkipTraining'

const FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action'
const ICON_BUTTON = `flex size-12 cursor-pointer items-center justify-center rounded-2xl border-2 border-ink bg-white ${FOCUS}`
/** Holds a row of the list to move it. */
const GRIP = `-ml-2 flex w-11 flex-none cursor-grab touch-none items-center justify-center rounded-2xl hover:bg-ink/10 active:cursor-grabbing ${FOCUS}`

/**
 * One training: its exercises, each with the latest result and how far the client has come. The coach
 * changes it here, the client starts it.
 */
export function TrainingCard({
  training,
  viewer,
  step,
  isPrepared,
  inDeck = false,
  onOpen,
  onEndurance,
}: {
  training: Training
  viewer: Role
  /** The step the client is at; null when their cycle is over. */
  step: string | null
  /** Whether nobody follows the plan yet, so that there may be no results to miss. */
  isPrepared: boolean
  /** In the deck on a phone: as tall as the deck, and the client starts and skips it with icons beside its name. */
  inDeck?: boolean
  onOpen: (open: Open) => void
  /** Opens the screen of an endurance training to change it, or, with `isDone`, of how any endurance went. */
  onEndurance: (isDone: boolean) => void
}) {
  const { t } = useTranslation()
  const { id, name, color, exercises, hasComments, decision, endurance, mark } = training
  // It leaves the plan once that is saved: until then it only shows.
  const isRemoved = mark === 'removed'
  const isEndurance = training.kind === 'endurance'
  const isCoach = viewer === 'coach'
  const adding = useAdding(id)
  const isStarted = isStartedOn(training, today())
  // In the deck these are icons beside the name, so that the exercises get all the room.
  const canStart = inDeck && !isCoach && step !== null && hasWork(training) && (!decision || decision.isSkipped)
  const canSkip = canStart && !decision
  const [isSkipping, setIsSkipping] = useState(false)
  // Asking again starts over, without what went wrong the last time.
  const [asked, setAsked] = useState(0)
  const askToSkip = () => {
    if (!isSkipping) setAsked(asked + 1)
    setIsSkipping(!isSkipping)
  }

  return (
    <Moving as="article" only={MOVES} className={`flex min-w-0 flex-col gap-3 slab p-4 md:p-5 ${inDeck ? 'h-full min-h-0' : ''} ${TRAINING_COLORS[color]}`}>
      {/* The icons go below a name whose words don't fit beside them. */}
      <header className={`flex items-center justify-between gap-3 pl-2 ${canStart ? 'flex-wrap gap-y-2' : ''}`}>
        <h3 className={`flex min-w-0 items-center gap-2.5 text-2xl font-extrabold md:text-3xl ${canStart ? 'flex-[1_1_min-content] wrap-break-word' : 'wrap-anywhere'}`}>
          {isEndurance && <Runner className="size-7 flex-none md:size-8" />}
          <span className={`${canStart ? 'min-w-[min(8rem,100%)]' : 'min-w-0'} ${isRemoved ? 'opacity-65' : ''}`}>
            {name}
            {mark && <Mark kind={mark} />}
          </span>
        </h3>
        <div className={`flex flex-none ${canStart ? 'gap-1.5 *:size-11' : 'gap-2'}`}>
          {/* The coach only answers comments, so there is nothing to open without any. */}
          {(!isCoach || hasComments) && (
            <button
              type="button"
              aria-label={t('comments.ofTraining', { name })}
              onClick={() => onOpen({ kind: 'comments', id })}
              className={ICON_BUTTON}
            >
              <MessageCircle aria-hidden className={`size-5 ${hasComments ? 'fill-action text-action' : ''}`} />
            </button>
          )}
          {canSkip && (
            <button
              type="button"
              aria-label={t('cycle.skip')}
              aria-expanded={isSkipping}
              onClick={askToSkip}
              className={ICON_BUTTON}
            >
              <SkipForward aria-hidden className="size-5" />
            </button>
          )}
          {canStart && (
            <button
              type="button"
              aria-label={t(isStarted ? 'workout.resume' : 'workout.start')}
              onClick={() => goTo(trainingPath(id))}
              className={`${ICON_BUTTON} bg-action! text-white`}
            >
              <Play aria-hidden className="size-5 fill-current" />
            </button>
          )}
          {isCoach && !isRemoved && (
            <button
              type="button"
              aria-label={t('client.changeTraining', { name })}
              onClick={() => (isEndurance ? onEndurance(false) : onOpen({ kind: 'training', id }))}
              className={ICON_BUTTON}
            >
              <Pencil aria-hidden className="size-5" />
            </button>
          )}
        </div>
      </header>
      {canSkip && (
        // The gap above belongs to what folds.
        <div className="-mt-3">
          <Leaving isGone={!isSkipping}>
            <div className="pt-3">
              <SkipTraining key={asked} id={id} step={step} onCancel={() => setIsSkipping(false)} />
            </div>
          </Leaving>
        </div>
      )}
      {decision && (
        <p className="flex items-center gap-2 pl-2 font-semibold">
          {decision.isSkipped ? (
            <CircleSlash aria-hidden className="size-5 flex-none" />
          ) : (
            <CircleCheck aria-hidden className="size-5 flex-none text-action" />
          )}
          {t(decision.isSkipped ? 'client.skippedOn' : 'client.completedOn', {
            day: formatDay(decision.date, currentLanguage()),
          })}
        </p>
      )}
      {hasWork(training) && (
        <div className={`flex flex-col gap-3 ${inDeck ? 'min-h-0 flex-1 overflow-y-auto' : ''} ${isRemoved ? 'opacity-65' : ''}`}>
          {!isEndurance && (
            <Exercises
              training={training}
              row={(exercise, canMove) => (
                <ExerciseRow
                  key={exercise.id}
                  exercise={exercise}
                  isPrepared={isPrepared}
                  isBrief={inDeck}
                  isCompleted={!!decision && !decision.isSkipped}
                  isOver={!!decision}
                  canMove={canMove && !isRemoved}
                  // Of a new or removed training it goes without saying.
                  mark={mark === 'added' || isRemoved ? undefined : exercise.mark}
                  onOpen={() => onOpen({ kind: 'exercise', id: exercise.id })}
                />
              )}
              section={(canMove) =>
                endurance && (
                  <SectionRow key={ENDURANCE} canMove={canMove && !isRemoved}>
                    <EnduranceBox
                      endurance={endurance}
                      isSection
                      onChange={isCoach && !isRemoved ? () => onOpen({ kind: 'endurance', id }) : undefined}
                      onDone={() => onEndurance(true)}
                    />
                  </SectionRow>
                )
              }
            />
          )}
          {isEndurance && endurance && <EnduranceBox endurance={endurance} isSection={false} onDone={() => onEndurance(true)} />}
        </div>
      )}
      {!inDeck && !isCoach && step !== null && (!decision || decision.isSkipped) && (
        <Moving className="flex flex-wrap gap-3">
          {hasWork(training) && (
            <Button look="action" className="flex-[2_1_auto]" onClick={() => goTo(trainingPath(id))}>
              {t(isStarted ? 'workout.resume' : 'workout.start')}
            </Button>
          )}
          {!decision && <SkipTraining id={id} step={step} />}
        </Moving>
      )}
      {isCoach && adding?.state === 'failed' && <Alert>{t('client.notAdded', { name: adding.name })}</Alert>}
      {isCoach && !isEndurance && !isRemoved && (
        <div className="flex gap-2 empty:hidden max-md:*:px-1 max-md:*:text-base max-[24rem]:*:text-sm">
          {exercises.filter(({ mark }) => mark !== 'removed').length < MAX_EXERCISES && (
            <button
              type="button"
              // One at a time, so that the same one isn't added again while it is on its way. Not
              // `disabled`: the closed sheet returns the keyboard focus here.
              aria-disabled={adding?.state === 'saving'}
              onClick={() => {
                if (adding?.state === 'saving') return
                forgetFailed(id)
                onOpen({ kind: 'newExercise', trainingId: id })
              }}
              className={`flex-1 ${ADD_BUTTON} aria-disabled:cursor-default aria-disabled:opacity-60`}
            >
              {adding?.state === 'saving' ? t('client.adding', { name: adding.name }) : t('client.addExercise')}
            </button>
          )}
          {!endurance && (
            <button type="button" onClick={() => onOpen({ kind: 'endurance', id })} className={`flex-1 ${ADD_BUTTON}`}>
              {t('endurance.addSection')}
            </button>
          )}
        </div>
      )}
    </Moving>
  )
}

type ItemId = Exercise['id'] | typeof ENDURANCE
const idOf = (item: Exercise | typeof ENDURANCE): ItemId => (item === ENDURANCE ? item : item.id)

/**
 * The exercises and the endurance among them, which the client and the coach can put in another order by
 * their grips: with a mouse, a finger, or space and the arrows. The order is the training's, so both see it.
 */
function Exercises({
  training,
  row,
  section,
}: {
  training: Training
  row: (exercise: Exercise, canMove: boolean) => ReactNode
  section: (canMove: boolean) => ReactNode
}) {
  const { t } = useTranslation()
  const { id, exercises } = training
  const reorder = useMutation(api.trainings.reorder)
  // Shown at once, until the server's order arrives.
  const [moved, setMoved] = useState<ItemId[] | null>(null)
  const { save, state } = useSaving(async (order: ItemId[]) => {
    try {
      await reorder({ id, order })
    } catch (error) {
      setMoved(null)
      throw error
    }
  })
  const items = itemsOf(training)
  const serverOrder = items.map(idOf).join()
  useEffect(() => setMoved(null), [serverOrder])
  const ids = moved ?? items.map(idOf)
  const shown = ids.flatMap((each) => items.find((item) => idOf(item) === each) ?? [])

  const left = useLeft(exercises)
  const leaving = (isThere: (place: number) => boolean) =>
    left
      .filter(({ place }) => isThere(place))
      .map(({ exercise }) => <LeavingRow key={`left-${exercise.id}`}>{row(exercise, false)}</LeavingRow>)

  const nameOfId = (each: ItemId) => {
    if (each === ENDURANCE) return t('endurance.short')
    const exercise = exercises.find((one) => one.id === each)
    return exercise ? nameOf(exercise, t) : ''
  }

  return (
    <Moving className="flex flex-col gap-3">
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <MovableList
        ids={ids}
        nameOf={nameOfId}
        onMove={(next) => {
          setMoved(next)
          void save(next)
        }}
      >
        <ul className="flex flex-col gap-2">
          {shown.flatMap((item, index) => {
            // Those that leave have their places among the exercises.
            const place = shown.slice(0, index).filter((each) => each !== ENDURANCE).length
            if (item === ENDURANCE) return [...(place === exercises.length ? leaving((each) => each >= place) : []), section(shown.length > 1)]
            return [...leaving((each) => each === place), row(item, shown.length > 1 && item.mark !== 'removed')]
          })}
          {shown.at(-1) !== ENDURANCE && leaving((place) => place >= exercises.length)}
        </ul>
      </MovableList>
    </Moving>
  )
}

/** Exercises that have just left the list with the plan saved or its changes discarded, and their places in it. */
function useLeft(exercises: Exercise[]) {
  const [before, setBefore] = useState(exercises)
  const [left, setLeft] = useState<{ exercise: Exercise; place: number }[]>([])
  if (exercises !== before) {
    setBefore(exercises)
    const gone = before.filter(({ id, mark }) => mark && !exercises.some((each) => each.id === id))
    if (gone.length > 0) {
      const stays = before.filter((each) => !gone.includes(each))
      setLeft(gone.map((exercise) => ({ exercise, place: stays.filter((each) => before.indexOf(each) < before.indexOf(exercise)).length })))
    }
  }
  useEffect(() => {
    if (left.length === 0) return
    const timer = setTimeout(() => setLeft([]), LEAVING_MS)
    return () => clearTimeout(timer)
  }, [left])
  return left
}

/** Until a `Leaving` has closed: `--time-fade-ahead` and `--time-close` in index.css. */
const LEAVING_MS = 400

/** Fades out a row that is gone, and closes its place with the gap above it. */
function LeavingRow({ children }: { children: ReactNode }) {
  const [isGone, setIsGone] = useState(false)
  useEffect(() => {
    // Shown as it was first, so that there is something to fade.
    const frame = requestAnimationFrame(() => setIsGone(true))
    return () => cancelAnimationFrame(frame)
  }, [])
  return (
    <li className="-mt-2">
      <Leaving isGone={isGone}>
        <ul className="pt-2">{children}</ul>
      </Leaving>
    </li>
  )
}

/** The endurance as one more row, with a grip like the exercises'. */
function SectionRow({ canMove, children }: { canMove: boolean; children: ReactNode }) {
  const { t } = useTranslation()
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: ENDURANCE })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative flex border-2 border-ink bg-white ${isDragging ? 'z-20 shadow-xl' : ''}`}
    >
      {children}
      {canMove && (
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          aria-label={t('client.moveExercise', { name: t('endurance.short') })}
          className={GRIP}
        >
          <GripVertical aria-hidden className="size-6" />
        </button>
      )}
    </li>
  )
}

/** Opens the exercise. Until then, the mouse or the keyboard on it shows a preview of its graph. */
function ExerciseRow({
  exercise,
  mark,
  isPrepared,
  isBrief,
  isCompleted,
  isOver,
  canMove,
  onOpen,
}: {
  exercise: Exercise
  isPrepared: boolean
  /** For the coach on a phone: without how far the client has come. */
  isBrief: boolean
  /** The training is completed: nothing in it is still to do. */
  isCompleted: boolean
  /** The training is completed or skipped: nothing in it is in progress. */
  isOver: boolean
  canMove: boolean
  mark: Exercise['mark']
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: exercise.id,
  })
  const [preview, setPreview] = useState<'above' | 'below' | null>(null)
  const language = currentLanguage()
  const { missing, sets, measure, results, hasComments, hasNewRecording } = exercise
  const quantity = quantitiesOf(exercise)[0]!
  const points = pointsOf(results, quantity)
  const change = changeOf(points, quantity, language)
  const progress = change && (change.from === null ? change.to : t('client.change', { from: change.from, to: change.to }))
  const latest = results.at(-1)
  // Done with a result in the step shown, whatever the week.
  const done = isPrepared ? null : exercise.done
  const isAll = !!done && done.sets.length >= sets
  const aim = aimOf(exercise, t(`client.measures.${measure}`))
  const weight = weightOf(exercise)

  const showPreview = ({ currentTarget }: SyntheticEvent) => {
    const { top, bottom } = currentTarget.getBoundingClientRect()
    setPreview(window.innerHeight - bottom > top ? 'below' : 'above')
  }

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative flex rounded-2xl border-2 border-ink bg-white/70 has-[button:hover]:bg-white ${isDragging ? 'z-20 bg-white shadow-xl' : ''}`}
    >
      <button
        type="button"
        // Fingers don't hover: a tap goes straight to the full graph.
        onPointerEnter={(event) => event.pointerType === 'mouse' && showPreview(event)}
        onPointerLeave={() => setPreview(null)}
        onFocus={(event) => event.currentTarget.matches(':focus-visible') && showPreview(event)}
        onBlur={() => setPreview(null)}
        onKeyDown={(event) => event.key === 'Escape' && setPreview(null)}
        onClick={() => {
          setPreview(null)
          onOpen()
        }}
        className={`flex min-w-0 flex-1 cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-2xl px-4 py-3 text-left ${mark === 'removed' ? 'opacity-65' : ''} ${FOCUS}`}
      >
        <span className="min-w-0 flex-[1_1_12rem]">
          <span className="block text-lg leading-snug font-bold wrap-anywhere md:text-xl">
            {nameOf(exercise, t)}
            {mark && <Mark kind={mark} />}
            {exercise.isSkipped && !isAll && <Skipped className="ml-2 align-[-0.2em]" />}
            {done && !isAll && !missing && !exercise.isSkipped && !isOver && <InProgress className="ml-2.5 align-[-0.05em]" />}
            {isAll && (
              <Check
                role="img"
                aria-label={t('client.done')}
                strokeWidth={4}
                className="ml-2 inline size-5 align-[-0.15em] text-action"
              />
            )}
            {hasNewRecording && (
              <span className="ml-1.5 inline-flex align-[-0.15em]">
                <Badge icon={Video} label={t('recordings.new')} isDark />
              </span>
            )}
            {hasComments && (
              <MessageCircle
                role="img"
                aria-label={t('comments.has')}
                className="ml-2 inline size-5 fill-action align-[-0.15em] text-action"
              />
            )}
          </span>
          {/* Once done, what was done; until then the plan, with last time's sets to go by. */}
          {!missing && (
            <span className="block font-semibold wrap-anywhere">
              {done ? (
                <span className="flex flex-wrap items-center gap-x-3">
                  {!isAll && (
                    <span>
                      <span className="sr-only">{t('client.sets')}: </span>
                      {t('client.ofAll', { done: done.sets.length, all: sets })}
                    </span>
                  )}
                  <SetsDone sets={done.sets} measure={measure} />
                </span>
              ) : (
                <>
                  <span className="flex flex-wrap items-center gap-x-3">
                    <Fact icon={QUANTITY_ICONS[measure]} label={t(measure === 'seconds' ? 'workout.aimTimed' : 'workout.aim')}>
                      {sets} × {aim}
                    </Fact>
                    {weight && (
                      <Fact icon={QUANTITY_ICONS.kg} label={t('workout.weight')}>
                        {weight}
                      </Fact>
                    )}
                  </span>
                  {latest && !isCompleted && (
                    <Fact icon={History} label={t('workout.before')} className="font-normal">
                      {formatSets(latest.sets, measure, language)}
                    </Fact>
                  )}
                </>
              )}
            </span>
          )}
        </span>
        {!isBrief && <span className="font-semibold">{progress ?? (isPrepared ? '' : t('client.noResults'))}</span>}
      </button>
      {canMove && (
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          aria-label={t('client.moveExercise', { name: nameOf(exercise, t) })}
          className={GRIP}
        >
          <GripVertical aria-hidden className="size-6" />
        </button>
      )}
      {/* It stays in line with the rows that have a grip. */}
      {mark === 'removed' && <span aria-hidden className="-ml-2 w-11 flex-none" />}
      {preview && progress && (
        <div
          aria-hidden
          className={`pointer-events-none absolute inset-x-3 z-10 slab bg-white p-5 ${preview === 'below' ? 'top-full mt-2' : 'bottom-full mb-2'}`}
        >
          <p className="flex items-center gap-2 font-semibold">
            <QuantityName quantity={quantity} className="size-5" />
            {progress}
          </p>
          <ProgressChart points={points} measure={measure} label="" isPreview className="h-28" />
        </div>
      )}
    </li>
  )
}
