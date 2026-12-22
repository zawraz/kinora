import { useMutation, useQuery } from 'convex/react'
import { ChevronLeft, CircleCheck } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Id } from '../../convex/_generated/dataModel'
import { api } from '../../convex/_generated/api'
import { MAX_AMOUNT, MAX_KG } from '../../convex/model/trainings'
import { Alert } from '../components/Alert'
import { Button } from '../components/Button'
import { INPUT } from '../components/Field'
import { Message } from '../components/Message'
import { Title } from '../components/Title'
import { currentLanguage } from '../i18n'
import { today, weekStart } from '../lib/dates'
import { goBack, goTo, HOME } from '../lib/path'
import { aimOf, formatSets, nameOf, resultsAround, type ClientPage, type Exercise, type Training } from '../lib/progress'
import { TRAINING_COLORS, TRAINING_TINTS } from '../lib/trainingColors'
import { useSaving } from '../lib/useSaving'
import { Comments } from './client/Comments'
import { ExerciseSheet } from './client/ExerciseSheet'
import { WeekMap } from './client/WeekMap'

const FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action'

/** A client doing one of their trainings, card by card. */
export function Workout({ id, clientId }: { id: string; clientId: Id<'users'> }) {
  const { t } = useTranslation()
  const page = useQuery(api.trainings.ofClient, { clientId, weekStart: weekStart(today()) })
  if (page === undefined) return <Message>{t('backend.connecting')}</Message>
  const training = page?.trainings.find((each) => each.id === id)
  if (!page || !training || training.exercises.length === 0) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 p-6 text-lg md:max-w-xl md:text-2xl">
        <p>{t('workout.notFound')}</p>
        <Button look="quiet" onClick={goBack}>
          {t('client.back')}
        </Button>
      </main>
    )
  }
  return <Deck page={page} training={training} />
}

const doneToday = (exercise: Exercise) => resultsAround(exercise.results, today()).now?.sets ?? []
/** Nothing is left to do of an exercise that is gone. */
const isDone = (exercise: Exercise) => !!exercise.missing || doneToday(exercise).length >= exercise.sets

/** The training as a deck: a card for each exercise, then the summary. */
function Deck({ page, training }: { page: ClientPage; training: Training }) {
  const { t } = useTranslation()
  const { exercises, name, color } = training
  // Coming back during a training opens the first card not done yet.
  const [chosen, setChosen] = useState(() => {
    const next = exercises.findIndex((exercise) => !isDone(exercise))
    return next === -1 ? exercises.length : next
  })
  // The coach can take exercises out meanwhile.
  const index = Math.min(chosen, exercises.length)
  const exercise = exercises[index]

  return (
    <main className="mx-auto flex w-full max-w-[100rem] flex-1 flex-col gap-5 p-6 md:gap-8 md:px-12">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <Title>{name}</Title>
          <p aria-live="polite" className="pt-1 text-lg md:text-2xl">
            {exercise ? t('workout.card', { number: index + 1, all: exercises.length }) : t('workout.end')}
          </p>
        </div>
        <Button look="quiet" className="flex-none" onClick={goBack}>
          {t('client.back')}
        </Button>
      </div>
      <div className="flex flex-col gap-8 lg:flex-row lg:gap-10">
        <nav aria-label={t('workout.cards')} className="hidden w-64 flex-none flex-col gap-2 lg:flex">
          {exercises.map((each, position) => (
            <button
              key={each.id}
              type="button"
              aria-current={position === index ? 'step' : undefined}
              onClick={() => setChosen(position)}
              className={`min-h-16 cursor-pointer rounded-2xl px-4 py-3 text-left ${FOCUS} ${position === index ? TRAINING_COLORS[color] : isDone(each) ? 'bg-panel' : 'bg-quiet'}`}
            >
              <span className="block text-lg font-semibold wrap-anywhere">{nameOf(each, t)}</span>
              {!each.missing && t('workout.setsOf', { done: doneToday(each).length, all: each.sets })}
            </button>
          ))}
        </nav>
        <div className="min-w-0 flex-1">
          {exercise ? (
            <Card key={exercise.id} training={training} index={index} exercise={exercise} onGo={setChosen} />
          ) : (
            <Summary training={training} step={page.current} onGo={setChosen} />
          )}
        </div>
        <div className={exercise ? 'hidden xl:block' : ''}>
          <WeekMap client={page} />
        </div>
      </div>
    </main>
  )
}

function Card({
  training: { id: trainingId, color, exercises },
  index,
  exercise,
  onGo,
}: {
  training: Training
  index: number
  exercise: Exercise
  onGo: (index: number) => void
}) {
  const { t } = useTranslation()
  const formId = useId()
  const [isOpen, setIsOpen] = useState(false)
  const create = useMutation(api.results.create)
  const update = useMutation(api.results.update)
  const language = currentLanguage()
  const { id, sets, measure, note, results, missing } = exercise
  const { now, before } = resultsAround(results, today())
  const done = now?.sets ?? []
  const isFull = isDone(exercise)
  const isLast = index === exercises.length - 1
  const [next, afterNext] = exercises.slice(index + 1)
  // Every set is saved at once, so nothing is lost when the phone goes back into the pocket.
  const { save, state } = useSaving(async (data: FormData) => {
    // 0 kg is how a set without a weight is entered.
    const kg = Number(data.get('kg'))
    const all = [...done, { amount: Number(data.get('amount')), kg: kg === 0 ? null : kg }]
    await (now ? update({ id: now.id, date: now.date, sets: all }) : create({ exerciseId: id, date: today(), sets: all }))
  })
  // As in the same set last time, but with the weight just used.
  const start = before?.sets[done.length] ?? before?.sets.at(-1) ?? done.at(-1)
  const { kg: startKg } = done.at(-1) ?? start ?? { kg: null }
  // A set is saved only with both numbers; skipping needs neither.
  const form = useRef<HTMLFormElement>(null)
  const [isFilled, setIsFilled] = useState(false)
  const check = () => setIsFilled(form.current?.checkValidity() ?? false)
  useEffect(check, [done.length])

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col motion-safe:animate-card">
        {afterNext && <Peek name={nameOf(afterNext, t)} className={`mx-6 ${TRAINING_TINTS[color].far}`} />}
        {next && <Peek name={nameOf(next, t)} className={`mx-3 ${afterNext ? '-mt-6' : ''} ${TRAINING_TINTS[color].near}`} />}
        <article
          className={`relative flex flex-col gap-4 slab p-5 md:gap-6 md:p-8 ${next ? '-mt-6' : ''} ${TRAINING_COLORS[color]}`}
        >
          <h2 className="text-3xl leading-tight font-extrabold tracking-tight wrap-anywhere md:text-5xl">{nameOf(exercise, t)}</h2>
          {missing ? (
            <p className="text-lg md:text-xl">{t(`client.missingText.${missing}`)}</p>
          ) : (
            <>
              <p className="text-lg md:text-xl">
                {sets} × {aimOf(exercise, t(`client.measures.${measure}`))}
                {before && `, ${t('client.latest', { sets: formatSets(before.sets, measure, language) })}`}
              </p>
              {note && <p className="rounded-2xl border-2 border-ink bg-white/60 px-4 py-3 text-lg whitespace-pre-wrap wrap-anywhere">{note}</p>}
              <ol aria-label={t('client.sets')} className="grid grid-cols-3 gap-2">
                {Array.from({ length: Math.max(sets, done.length) }, (_, position) => {
                  const set = done[position]
                  const look = set
                    ? 'border-2 border-ink bg-ink text-white'
                    : `border-2 border-ink ${position === done.length ? 'bg-signal' : 'bg-white'}`
                  return (
                    <li
                      key={position}
                      className={`flex min-h-14 items-center justify-center rounded-2xl px-1 text-center font-bold md:text-xl ${look}`}
                    >
                      {set ? formatSets([set], measure, language) : t('client.set', { number: position + 1 })}
                    </li>
                  )
                })}
              </ol>
              {!isFull && (
                <form
                  ref={form}
                  id={formId}
                  onInput={check}
                  onSubmit={(event) => {
                    event.preventDefault()
                    void save(new FormData(event.currentTarget))
                  }}
                >
                  {/* A saved set brings fresh fields for the next one. */}
                  <div key={done.length} className="grid gap-3 md:grid-cols-2 md:gap-6">
                    <Stepper
                      name="amount"
                      label={t(`client.quantities.${measure}`)}
                      start={start?.amount}
                      step={measure === 'seconds' ? 5 : 1}
                      min={1}
                      max={MAX_AMOUNT}
                      isWhole
                    />
                    <Stepper
                      name="kg"
                      label={t('client.weight')}
                      // Once there is a set to go by, no weight shows as 0.
                      start={startKg ?? (start ? 0 : undefined)}
                      step={1}
                      min={-MAX_KG}
                      max={MAX_KG}
                    />
                  </div>
                  <p aria-live="polite" className="pt-3 md:text-lg">
                    {isFilled ? t('workout.noWeight') : t('workout.fillSet')}
                  </p>
                </form>
              )}
            </>
          )}
          <button
            type="button"
            onClick={() => setIsOpen(true)}
            className={`min-h-12 cursor-pointer self-start rounded-2xl border-2 border-ink bg-white/70 px-5 font-semibold md:text-lg ${FOCUS}`}
          >
            {t('workout.details')}
          </button>
        </article>
      </div>
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      {/* Within reach of the thumb however long the card is. */}
      <div className="sticky bottom-0 -mb-6 flex gap-3 bg-concrete pt-2 pb-6">
        {index > 0 && (
          <Button look="quiet" aria-label={t('workout.previous')} className="flex-none px-4!" onClick={() => onGo(index - 1)}>
            <ChevronLeft aria-hidden className="size-6" />
          </Button>
        )}
        {isFull ? (
          <Button look="action" className="flex-1" onClick={() => onGo(index + 1)}>
            {t(isLast ? 'workout.finish' : 'workout.next')}
          </Button>
        ) : (
          <>
            <Button look="quiet" className="flex-1 px-3!" onClick={() => onGo(index + 1)}>
              {t('workout.skip')}
            </Button>
            <Button type="submit" form={formId} look="action" className="flex-2 px-3!" disabled={state === 'saving' || !isFilled}>
              {t('workout.saveSet', { number: done.length + 1 })}
            </Button>
          </>
        )}
      </div>
      {isOpen && (
        <ExerciseSheet trainingId={trainingId} exercise={exercise} viewer="client" onClose={() => setIsOpen(false)} />
      )}
    </div>
  )
}

/** The top edge of a card further down the deck. */
function Peek({ name, className }: { name: string; className: string }) {
  return (
    <div aria-hidden className={`relative truncate border-3 border-b-0 border-ink px-5 pt-2 pb-8 font-semibold ${className}`}>
      {name}
    </div>
  )
}

/** A number to type, or to change with a thumb. */
function Stepper({
  name,
  label,
  start,
  step,
  min,
  max,
  isWhole = false,
}: {
  name: string
  label: string
  start: number | undefined
  step: number
  min: number
  max: number
  /** Whole numbers only, such as reps; a weight can have decimals and a minus. */
  isWhole?: boolean
}) {
  const { t } = useTranslation()
  const id = useId()
  const input = useRef<HTMLInputElement>(null)
  const change = (by: number) => {
    const value = Math.min(max, Math.max(min, Number(input.current!.value) + by))
    input.current!.value = String(Number(value.toFixed(2)))
    // Typing tells the form by itself; a press of a button has to.
    input.current!.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const button = `flex size-14 flex-none cursor-pointer items-center justify-center rounded-2xl border-2 border-ink bg-white text-3xl font-semibold ${FOCUS}`

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <label htmlFor={id} className="flex-[1_0_6.5rem] font-semibold md:flex-[1_0_100%] md:text-xl">
        {label}
      </label>
      <div className="flex flex-[2_1_11rem] items-center gap-2">
        <button type="button" aria-label={t('workout.less', { what: label })} onClick={() => change(-step)} className={button}>
          −
        </button>
        <input
          ref={input}
          id={id}
          name={name}
          type="number"
          // No inputMode for the weight: phone keyboards for decimals have no minus.
          inputMode={isWhole ? 'numeric' : undefined}
          min={min}
          max={max}
          step={isWhole ? 1 : 'any'}
          required
          placeholder="–"
          defaultValue={start}
          className={`${INPUT} px-1! text-center text-2xl font-extrabold [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none`}
        />
        <button type="button" aria-label={t('workout.more', { what: label })} onClick={() => change(step)} className={button}>
          +
        </button>
      </div>
    </div>
  )
}

/** After the last card: what was done, a word to the coach, and the client's say that this is it. */
function Summary({
  training,
  step,
  onGo,
}: {
  training: Training
  step: string | null
  onGo: (index: number) => void
}) {
  const { t } = useTranslation()
  const { id, decision } = training
  // Nothing is left to complete once the cycle is over.
  const isCompleted = step === null || decision?.isSkipped === false
  const complete = useMutation(api.trainings.complete)
  const { save: finish, state } = useSaving(async () => {
    if (step !== null) await complete({ id, step, date: today() })
    goTo(HOME)
  })
  const exercises = training.exercises.filter(({ missing }) => !missing)
  const sum = (count: (exercise: Exercise) => number) => exercises.reduce((total, each) => total + count(each), 0)
  const counts = [
    {
      label: t('client.setsDone'),
      done: sum((each) => Math.min(doneToday(each).length, each.sets)),
      all: sum(({ sets }) => sets),
    },
    { label: t('workout.cardsDone'), done: exercises.filter(isDone).length, all: exercises.length },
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
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <div className="flex flex-wrap gap-3">
        {isCompleted ? (
          <Button look="action" className="flex-auto md:flex-none" onClick={() => goTo(HOME)}>
            {t('workout.home')}
          </Button>
        ) : (
          <Button
            look="action"
            className="flex-auto md:flex-none"
            disabled={state === 'saving'}
            onClick={() => void finish()}
          >
            {t('workout.complete')}
          </Button>
        )}
        <Button look="quiet" className="flex-auto md:flex-none" onClick={() => onGo(training.exercises.length - 1)}>
          {t('workout.previous')}
        </Button>
      </div>
    </div>
  )
}
