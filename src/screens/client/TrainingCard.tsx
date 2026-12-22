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
import { Check, CircleCheck, CircleSlash, GripVertical, MessageCircle, Pencil } from 'lucide-react'
import { useEffect, useState, type ReactNode, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import type { Role } from '../../../convex/model/roles'
import { MAX_EXERCISES } from '../../../convex/model/trainings'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { ProgressChart } from '../../components/ProgressChart'
import { currentLanguage } from '../../i18n'
import { formatDay, today } from '../../lib/dates'
import { upAndDownInOneColumn } from '../../lib/dragging'
import { goTo, trainingPath } from '../../lib/path'
import { useSaving } from '../../lib/useSaving'
import {
  aimOf,
  changeOf,
  formatSets,
  nameOf,
  pointsOf,
  quantitiesOf,
  weightOf,
  type Exercise,
  type Training,
} from '../../lib/progress'
import { TRAINING_COLORS } from '../../lib/trainingColors'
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
  week,
  step,
  isPrepared,
  inDeck = false,
  onOpen,
}: {
  training: Training
  viewer: Role
  week: string
  /** The step the client is at; null when their cycle is over. */
  step: string | null
  /** Whether nobody follows the plan yet, so that there may be no results to miss. */
  isPrepared: boolean
  /** In the deck on a phone: as tall as the deck, and the start and skip buttons are in its footer. */
  inDeck?: boolean
  onOpen: (open: Open) => void
}) {
  const { t } = useTranslation()
  const { id, name, color, exercises, hasComments, decision } = training
  const isCoach = viewer === 'coach'
  const isStarted = exercises.some(({ results }) => results.at(-1)?.date === today())

  return (
    <article className={`flex min-w-0 flex-col gap-3 slab p-4 md:p-5 ${inDeck ? 'h-full min-h-0' : ''} ${TRAINING_COLORS[color]}`}>
      <header className="flex items-center justify-between gap-3 pl-2">
        <h3 className="min-w-0 text-2xl font-extrabold wrap-anywhere md:text-3xl">{name}</h3>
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
              onClick={() => onOpen({ kind: 'training', id })}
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
      {exercises.length > 0 && (
        <Exercises
          training={training}
          className={inDeck ? 'min-h-0 flex-1 overflow-y-auto' : ''}
          row={(exercise, canMove) => (
            <ExerciseRow
              key={exercise.id}
              exercise={exercise}
              week={week}
              isPrepared={isPrepared}
              isCompleted={!!decision && !decision.isSkipped}
              canMove={canMove}
              onOpen={() => onOpen({ kind: 'exercise', id: exercise.id })}
            />
          )}
        />
      )}
      {!inDeck && !isCoach && step !== null && (!decision || decision.isSkipped) && (
        <div className="flex flex-wrap gap-3">
          {exercises.length > 0 && (
            <Button look="action" className="flex-[2_1_auto]" onClick={() => goTo(trainingPath(id))}>
              {t(isStarted ? 'workout.resume' : 'workout.start')}
            </Button>
          )}
          {!decision && <SkipTraining id={id} step={step} />}
        </div>
      )}
      {isCoach && exercises.length < MAX_EXERCISES && (
        <button
          type="button"
          onClick={() => onOpen({ kind: 'newExercise', trainingId: id })}
          className={`min-h-12 cursor-pointer rounded-2xl border-3 border-dashed border-ink px-4 text-lg font-semibold ${FOCUS}`}
        >
          {t('client.addExercise')}
        </button>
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
  className,
  row,
}: {
  training: Training
  className: string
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
          <ul className={`flex flex-col gap-2 ${className}`}>{shown.map((exercise) => row(exercise, shown.length > 1))}</ul>
        </SortableContext>
      </DndContext>
    </>
  )
}

function ExerciseRow({
  exercise,
  week,
  isPrepared,
  isCompleted,
  canMove,
  onOpen,
}: {
  exercise: Exercise
  week: string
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
  const { missing, sets, measure, results, hasComments } = exercise
  const quantity = quantitiesOf(exercise)[0]!
  const points = pointsOf(results, quantity)
  const change = changeOf(points, quantity, language)
  const progress = change && (change.from === null ? change.to : t('client.change', { from: change.from, to: change.to }))
  const latest = results.at(-1)
  const isDone = !isPrepared && !!latest && latest.date >= week
  const aim = aimOf(exercise, t(`client.measures.${measure}`))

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
            {isDone && (
              <Check
                role="img"
                aria-label={t('client.doneThisWeek')}
                strokeWidth={4}
                className="ml-2 inline size-5 align-[-0.15em] text-action"
              />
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
            <span className="block wrap-anywhere">
              {isDone ? (
                formatSets(latest.sets, measure, language)
              ) : (
                <>
                  {sets} × {aim}
                  {weightOf(exercise) && ` · ${weightOf(exercise)}`}
                  {latest && !isCompleted && `, ${t('client.latest', { sets: formatSets(latest.sets, measure, language) })}`}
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
          <p className="font-semibold">
            {t(`client.quantities.${quantity}`)}: {progress}
          </p>
          <ProgressChart points={points} measure={measure} label="" isPreview className="h-28" />
        </div>
      )}
    </li>
  )
}
