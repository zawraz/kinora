import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
} from '@dnd-kit/core'
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useMutation } from 'convex/react'
import { Check, CircleCheck, CircleSlash, GripVertical, History, MessageCircle, Pencil, Video } from 'lucide-react'
import { useEffect, useState, type ReactNode, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Role } from '../../../convex/model/roles'
import { MAX_EXERCISES } from '../../../convex/model/trainings'
import { Alert } from '../../components/Alert'
import { Badge } from '../../components/Badge'
import { Button } from '../../components/Button'
import { ProgressChart } from '../../components/ProgressChart'
import { Fact, QuantityName, SetsDone } from '../../components/Quantity'
import { Runner } from '../../components/Runner'
import { ADD_BUTTON } from '../../components/classes'
import { currentLanguage } from '../../i18n'
import { forgetFailed, useAdding } from '../../lib/adding'
import { formatDay, today } from '../../lib/dates'
import { upAndDownInOneColumn } from '../../lib/dragging'
import { goTo, trainingPath } from '../../lib/path'
import { QUANTITY_ICONS } from '../../lib/quantityIcons'
import { useSaving } from '../../lib/useSaving'
import {
  aimOf,
  changeOf,
  formatSets,
  hasWork,
  isStartedOn,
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
  /** In the deck on a phone: as tall as the deck, and the start and skip buttons are in its footer. */
  inDeck?: boolean
  onOpen: (open: Open) => void
  /** Opens the training's endurance to change it, or, with `isDone`, to see how it went. None where it is open already. */
  onEndurance?: (isDone: boolean) => void
}) {
  const { t } = useTranslation()
  const { id, name, color, exercises, hasComments, decision, endurance } = training
  const isEndurance = training.kind === 'endurance'
  const isCoach = viewer === 'coach'
  const adding = useAdding(id)
  const isStarted = isStartedOn(training, today())

  return (
    <article className={`flex min-w-0 flex-col gap-3 slab p-4 md:p-5 ${inDeck ? 'h-full min-h-0' : ''} ${TRAINING_COLORS[color]}`}>
      <header className="flex items-center justify-between gap-3 pl-2">
        <h3 className="flex min-w-0 items-center gap-2.5 text-2xl font-extrabold wrap-anywhere md:text-3xl">
          {isEndurance && <Runner className="size-7 flex-none md:size-8" />}
          <span className="min-w-0">{name}</span>
        </h3>
        <div className="flex flex-none gap-2">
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
          {isCoach && (
            <button
              type="button"
              aria-label={t('client.changeTraining', { name })}
              onClick={() => (isEndurance ? onEndurance?.(false) : onOpen({ kind: 'training', id }))}
              className={ICON_BUTTON}
            >
              <Pencil aria-hidden className="size-5" />
            </button>
          )}
        </div>
      </header>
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
        <div className={`flex flex-col gap-3 ${inDeck ? 'min-h-0 flex-1 overflow-y-auto' : ''}`}>
          {exercises.length > 0 && (
            <Exercises
              training={training}
              row={(exercise, canMove) => (
                <ExerciseRow
                  key={exercise.id}
                  exercise={exercise}
                  isPrepared={isPrepared}
                  isCompleted={!!decision && !decision.isSkipped}
                  canMove={canMove}
                  onOpen={() => onOpen({ kind: 'exercise', id: exercise.id })}
                />
              )}
            />
          )}
          {endurance && (
            <EnduranceBox
              endurance={endurance}
              isSection={!isEndurance}
              onChange={onEndurance && isCoach && !isEndurance ? () => onEndurance(false) : undefined}
              onDone={onEndurance && (() => onEndurance(true))}
            />
          )}
        </div>
      )}
      {!inDeck && !isCoach && step !== null && (!decision || decision.isSkipped) && (
        <div className="flex flex-wrap gap-3">
          {hasWork(training) && (
            <Button look="action" className="flex-[2_1_auto]" onClick={() => goTo(trainingPath(id))}>
              {t(isStarted ? 'workout.resume' : 'workout.start')}
            </Button>
          )}
          {!decision && <SkipTraining id={id} step={step} />}
        </div>
      )}
      {isCoach && adding?.state === 'failed' && <Alert>{t('client.notAdded', { name: adding.name })}</Alert>}
      {isCoach && !isEndurance && (
        <div className="flex gap-2 empty:hidden max-md:*:px-1 max-md:*:text-base max-[24rem]:*:text-sm">
          {exercises.length < MAX_EXERCISES && (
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
          {!endurance && onEndurance && (
            <button type="button" onClick={() => onEndurance(false)} className={`flex-1 ${ADD_BUTTON}`}>
              {t('endurance.addSection')}
            </button>
          )}
        </div>
      )}
    </article>
  )
}

/** Opens the exercise. Until then, the mouse or the keyboard on it shows a preview of its graph. */
type ExerciseId = Exercise['id']

/**
 * The exercises, which the client and the coach can put in another order by their grips: with a
 * mouse, a finger, or space and the arrows. The order is the training's, so both see it.
 */
function Exercises({
  training: { id, exercises },
  row,
}: {
  training: Training
  row: (exercise: Exercise, canMove: boolean) => ReactNode
}) {
  const { t } = useTranslation()
  const reorder = useMutation(api.trainings.reorder)
  // Shown at once, until the server's order arrives.
  const [moved, setMoved] = useState<ExerciseId[] | null>(null)
  const { save, state } = useSaving(async (order: ExerciseId[]) => {
    try {
      await reorder({ id, order })
    } catch (error) {
      setMoved(null)
      throw error
    }
  })
  const serverOrder = exercises.map((exercise) => exercise.id).join()
  useEffect(() => setMoved(null), [serverOrder])
  const ids = moved ?? exercises.map((exercise) => exercise.id)
  const shown = ids.flatMap((each) => exercises.find((exercise) => exercise.id === each) ?? [])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const drop = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const next = arrayMove(ids, ids.indexOf(active.id as ExerciseId), ids.indexOf(over.id as ExerciseId))
    setMoved(next)
    void save(next)
  }
  const nameOfId = (each: unknown) => {
    const exercise = exercises.find((one) => one.id === each)
    return exercise ? nameOf(exercise, t) : ''
  }
  const placeOf = (each: unknown) => ids.indexOf(each as ExerciseId) + 1
  const all = ids.length
  const announcements: Announcements = {
    onDragStart: ({ active }) => t('home.moving', { name: nameOfId(active.id), place: placeOf(active.id), all }),
    onDragOver: ({ active, over }) =>
      over ? t('home.movedTo', { name: nameOfId(active.id), place: placeOf(over.id), all }) : undefined,
    onDragEnd: ({ active, over }) =>
      t('home.dropped', { name: nameOfId(active.id), place: placeOf((over ?? active).id), all }),
    onDragCancel: ({ active }) => t('home.moveCancelled', { name: nameOfId(active.id) }),
  }

  return (
    <>
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[upAndDownInOneColumn]}
        // Only up and down: the handle sits by the edge of the deck, which would otherwise slide sideways.
        autoScroll={{ threshold: { x: 0, y: 0.2 } }}
        onDragEnd={drop}
        accessibility={{ announcements, screenReaderInstructions: { draggable: t('client.moveHint') } }}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ul className="flex flex-col gap-2">{shown.map((exercise) => row(exercise, shown.length > 1))}</ul>
        </SortableContext>
      </DndContext>
    </>
  )
}

function ExerciseRow({
  exercise,
  isPrepared,
  isCompleted,
  canMove,
  onOpen,
}: {
  exercise: Exercise
  isPrepared: boolean
  /** The training is completed: nothing in it is still to do. */
  isCompleted: boolean
  canMove: boolean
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
        className={`flex min-w-0 flex-1 cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-2xl px-4 py-3 text-left ${FOCUS}`}
      >
        <span className="min-w-0 flex-[1_1_12rem]">
          <span className="block text-lg leading-snug font-bold wrap-anywhere md:text-xl">
            {nameOf(exercise, t)}
            {done && (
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
                <SetsDone sets={done.sets} measure={measure} />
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
        <span className="font-semibold">{progress ?? (isPrepared ? '' : t('client.noResults'))}</span>
      </button>
      {canMove && (
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          aria-label={t('client.moveExercise', { name: nameOf(exercise, t) })}
          className={`-ml-2 flex w-11 flex-none cursor-grab touch-none items-center justify-center rounded-2xl hover:bg-ink/10 active:cursor-grabbing ${FOCUS}`}
        >
          <GripVertical aria-hidden className="size-6" />
        </button>
      )}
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
