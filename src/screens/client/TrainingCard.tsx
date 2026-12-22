import { Check, CircleCheck, CircleSlash, MessageCircle, Pencil } from 'lucide-react'
import { useState, type SyntheticEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { Role } from '../../../convex/model/roles'
import { MAX_EXERCISES } from '../../../convex/model/trainings'
import { Button } from '../../components/Button'
import { ProgressChart } from '../../components/ProgressChart'
import { currentLanguage } from '../../i18n'
import { formatDay, today } from '../../lib/dates'
import { goTo, trainingPath } from '../../lib/path'
import { aimOf, changeOf, formatSets, nameOf, pointsOf, quantitiesOf, type Exercise, type Training } from '../../lib/progress'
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
        <ul className={`flex flex-col gap-2 ${inDeck ? 'min-h-0 flex-1 overflow-y-auto' : ''}`}>
          {exercises.map((exercise) => (
            <ExerciseRow
              key={exercise.id}
              exercise={exercise}
              week={week}
              isPrepared={isPrepared}
              onOpen={() => onOpen({ kind: 'exercise', id: exercise.id })}
            />
          ))}
        </ul>
      )}
      {!inDeck && !isCoach && decision && !decision.isSkipped && exercises.length > 0 && (
        <Button look="quiet" className="self-start" onClick={() => goTo(trainingPath(id))}>
          {t('workout.correct')}
        </Button>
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
function ExerciseRow({
  exercise,
  week,
  isPrepared,
  onOpen,
}: {
  exercise: Exercise
  week: string
  isPrepared: boolean
  onOpen: () => void
}) {
  const { t } = useTranslation()
  const [preview, setPreview] = useState<'above' | 'below' | null>(null)
  const language = currentLanguage()
  const { missing, sets, measure, results, hasComments } = exercise
  const quantity = quantitiesOf(exercise)[0]!
  const points = pointsOf(results, quantity)
  const change = changeOf(points, quantity, language)
  const progress = change && (change.from === null ? change.to : t('client.change', { from: change.from, to: change.to }))
  const latest = results.at(-1)
  const aim = aimOf(exercise, t(`client.measures.${measure}`))

  const showPreview = ({ currentTarget }: SyntheticEvent) => {
    const { top, bottom } = currentTarget.getBoundingClientRect()
    setPreview(window.innerHeight - bottom > top ? 'below' : 'above')
  }

  return (
    <li className="relative">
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
        className={`flex w-full cursor-pointer flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-2xl border-2 border-ink bg-white/70 px-4 py-3 text-left hover:bg-white ${FOCUS}`}
      >
        <span className="min-w-0 flex-[1_1_12rem]">
          <span className="block text-lg leading-snug font-bold wrap-anywhere md:text-xl">
            {nameOf(exercise, t)}
            {!isPrepared && latest && latest.date >= week && (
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
          {!missing && (
            <span className="block wrap-anywhere">
              {sets} × {aim}
              {latest && `, ${t('client.latest', { sets: formatSets(latest.sets, measure, language) })}`}
            </span>
          )}
        </span>
        <span className="font-semibold">{progress ?? (isPrepared ? '' : t('client.noResults'))}</span>
      </button>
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
