import { useMutation, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { ChevronDown, CircleCheck, CircleSlash } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { BODY_PARTS } from '../../convex/model/bodyParts'
import { MAX_REMARKS } from '../../convex/model/reviews'
import { Alert } from '../components/Alert'
import { BodyMap } from '../components/BodyMap'
import { Button } from '../components/Button'
import { Choice } from '../components/Choice'
import { Message } from '../components/Message'
import { ProgressChart } from '../components/ProgressChart'
import { QuantityName } from '../components/Quantity'
import { Title } from '../components/Title'
import { currentLanguage } from '../i18n'
import { formatDay, formatFullDay, today, weekStart } from '../lib/dates'
import { clientPath, goBack, goTo, HOME, openPart } from '../lib/path'
import { hasTrainings } from '../lib/plan'
import { changeOf, nameOf, pointsOf, quantitiesOf } from '../lib/progress'
import { useIsPhone } from '../lib/useIsPhone'
import { useSaving } from '../lib/useSaving'
import { ChangeList } from './ChangeList'
import { NewComments } from './client/Comments'
import { PreparedNotice } from './client/PreparedNotice'
import { NewPlan } from './NewPlan'
import { INPUT } from '../components/classes'
import { levelOf } from '../lib/bodyMap'

type Pending = NonNullable<FunctionReturnType<typeof api.reviews.pending>>

/** Half-written remarks for each client, so that a look at the plan doesn't lose them. */
const drafts = new Map<string, string>()

/**
 * A coach goes over what a client has done and decides what comes next. It is about the oldest step
 * waiting, or about how things are going when there is none. `onDone` comes after the last one.
 */
export function Review({ clientId, onDone = () => goTo(HOME) }: { clientId: string; onDone?: () => void }) {
  const { t } = useTranslation()
  const pending = useQuery(api.reviews.pending, { clientId })
  const client = useQuery(api.trainings.ofClient, { clientId, weekStart: weekStart(today()) })

  if (pending === undefined || client === undefined) return <Message>{t('backend.connecting')}</Message>
  if (pending === null || client === null) {
    return (
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-4 p-6 text-lg md:max-w-xl md:text-2xl">
        <p>{t('client.notFound')}</p>
        <Button look="quiet" onClick={goBack}>
          {t('client.back')}
        </Button>
      </main>
    )
  }
  const [step] = pending.steps
  const name = pending.name ?? t('home.noName')
  const hasPlan = hasTrainings(client)
  const isPreparing = client.draft !== null || client.next !== null

  return (
    <main className="mx-auto flex w-full max-w-[100rem] flex-1 flex-col gap-8 p-6 md:gap-10 md:px-12 min-[150rem]:max-w-[132rem]">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <Title>{name}</Title>
          <p className="pt-1 text-lg md:text-2xl">
            {step
              ? t(step.place.mesocycle === null ? 'review.step' : 'review.week', {
                  ...step.place,
                  day: formatFullDay(step.finishedOn, currentLanguage()),
                })
              : t('review.soFar')}
          </p>
          {pending.steps.length > 1 && <p className="text-lg">{t('review.more', { number: pending.steps.length - 1 })}</p>}
        </div>
        <Button look="quiet" onClick={goBack}>
          {t('client.back')}
        </Button>
      </div>
      {step && <Decisions step={step} />}
      <NewComments clientId={pending.id} />
      <Progress pending={pending} />
      <section className="flex flex-col gap-4">
        <h2 className="text-2xl font-bold md:text-3xl">{t('review.whatNext')}</h2>
        {hasPlan && client.current === null && !isPreparing && (
          <p className="max-w-3xl rounded-2xl bg-card-warmup p-4 text-lg md:text-xl">{t('review.over')}</p>
        )}
        <PreparedNotice client={client} />
        {client.draft === null && <NewPlan clientId={pending.id} hasPlan={hasPlan} />}
        {hasPlan && (
          <Button look="quiet" className="md:self-start" onClick={() => openPart(clientPath(pending.id, 'plan'))}>
            {t('review.changePlan')}
          </Button>
        )}
      </section>
      <Finish key={step?.id} pending={pending} onDone={onDone} />
    </main>
  )
}

/** What the client did with each training of the step. */
function Decisions({ step: { trainings } }: { step: Pending['steps'][number] }) {
  const { t } = useTranslation()
  return (
    <ul className="flex flex-wrap gap-2 text-lg">
      {trainings.map(({ name, date, isSkipped }, index) => (
        <li
          key={index}
          className={`flex items-center gap-2 rounded-2xl px-4 py-2.5 wrap-anywhere ${isSkipped ? 'bg-quiet' : 'bg-card-a'}`}
        >
          {isSkipped ? (
            <CircleSlash aria-hidden className="size-5 flex-none" />
          ) : (
            <CircleCheck aria-hidden className="size-5 flex-none text-action" />
          )}
          <span>
            <strong>{name}</strong>{' '}
            {t(isSkipped ? 'review.skippedOn' : 'review.completedOn', { day: formatDay(date, currentLanguage()) })}
          </span>
        </li>
      ))}
    </ul>
  )
}

const SPANS = ['week', 'cycle', 'program', 'ever'] as const
type Span = (typeof SPANS)[number]

/** What the client has done over the chosen time: numbers, body parts and a graph for each exercise. */
function Progress({ pending }: { pending: Pending }) {
  const { t } = useTranslation()
  const [span, setSpan] = useState<Span>('cycle')
  const from = { week: weekStart(today()), cycle: pending.cycleFrom, program: pending.programFrom, ever: '' }[span]
  const progress = useQuery(api.reviews.progress, { clientId: pending.id, from })
  // The exercises whose graphs are open, the latest last. A phone has room for that one only.
  const [opened, setOpened] = useState<string[]>([])
  const isPhone = useIsPhone()
  const shown = isPhone ? opened.slice(-1) : opened
  const toggle = (id: string) =>
    setOpened(shown.includes(id) ? shown.filter((each) => each !== id) : isPhone ? [id] : [...shown, id])
  const setsOf = new Map(progress?.bodyParts.map(({ part, sets }) => [part, sets]))
  const worked = BODY_PARTS.filter((part) => setsOf.get(part))
  const most = Math.max(...setsOf.values(), 1)

  return (
    <section className="flex flex-col gap-5">
      <h2 className="text-2xl font-bold md:text-3xl">{t('review.progress')}</h2>
      <Choice
        label={t('review.span')}
        options={SPANS.map((value) => ({ value, label: t(`review.spans.${value}`) }))}
        value={span}
        onChange={setSpan}
      />
      {progress && (
        <div className="flex flex-col gap-6 lg:flex-row lg:gap-10">
          <div className="flex flex-none flex-col gap-4 lg:w-88">
            <dl className="flex flex-wrap gap-3 *:flex-auto">
              {(['completed', 'skipped', 'sets'] as const).map((key) => (
                <div key={key} className="flex min-w-0 flex-col-reverse justify-end rounded-2xl bg-panel p-3 md:p-4">
                  <dt>{t(`review.counts.${key}`)}</dt>
                  <dd className="text-2xl font-extrabold md:text-3xl">{progress[key]}</dd>
                </div>
              ))}
            </dl>
            <div className="mx-auto">
              <BodyMap
                label={
                  worked.length > 0
                    ? t('review.mapLabel', {
                        parts: worked.map((part) => `${t(`bodyParts.${part}`)}: ${setsOf.get(part)}`).join(', '),
                      })
                    : t('review.nothing')
                }
                // Next to the part worked most, whatever the time chosen: seven steps to the darkest.
                fillOf={(part) => levelOf(Math.ceil((7 * (setsOf.get(part) ?? 0)) / most))}
                className="h-56 md:h-72"
              />
            </div>
          </div>
          {progress.exercises.length === 0 ? (
            <p className="flex-1 self-start slab bg-quiet p-6 text-lg md:text-xl">{t('review.nothing')}</p>
          ) : (
            <ul className="grid min-w-0 flex-1 content-start items-start gap-3 md:grid-cols-[repeat(auto-fill,minmax(18rem,1fr))]">
              {progress.exercises.map((exercise) => (
                <ExerciseProgress
                  key={exercise.id}
                  exercise={exercise}
                  isOpen={shown.includes(exercise.id)}
                  onToggle={() => toggle(exercise.id)}
                />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

type Worked = NonNullable<FunctionReturnType<typeof api.reviews.progress>>['exercises'][number]

/** How far an exercise has come, in a line; its graph opens below. With one result there is no graph to open. */
function ExerciseProgress({ exercise, isOpen, onToggle }: { exercise: Worked; isOpen: boolean; onToggle: () => void }) {
  const { t } = useTranslation()
  const graphId = useId()
  const quantity = quantitiesOf(exercise)[0]!
  const points = pointsOf(exercise.results, quantity)
  const change = changeOf(points, quantity, currentLanguage())
  const line = (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="text-lg wrap-anywhere md:text-xl">{nameOf(exercise, t)}</span>
      <span className="relative flex items-center gap-2 font-sans text-base font-bold">
        <QuantityName quantity={quantity} className="size-5" />
        <span className="min-w-0">
          {change && (change.from === null ? change.to : t('client.change', { from: change.from, to: change.to }))}
        </span>
      </span>
    </span>
  )
  const space = 'px-4 py-3 md:px-5 md:py-4'

  return (
    <li className="min-w-0 slab bg-quiet">
      <h3>
        {points.length > 1 ? (
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={graphId}
            onClick={onToggle}
            className={`flex w-full cursor-pointer items-center justify-between gap-4 text-left focus-visible:outline-3 focus-visible:outline-action ${space}`}
          >
            {line}
            <ChevronDown aria-hidden strokeWidth={2.5} className={`size-6 flex-none ${isOpen ? 'rotate-180' : ''}`} />
          </button>
        ) : (
          <span className={`block ${space}`}>{line}</span>
        )}
      </h3>
      <div id={graphId} hidden={!isOpen} className="px-4 pb-4 md:px-5 md:pb-5">
        {isOpen && <ProgressChart points={points} measure={exercise.measure} label="" isPreview className="h-28" />}
      </div>
    </li>
  )
}

/** The end of a review: what the client will be told, and a word from the coach if there is one. */
function Finish({ pending: { id, steps, changes }, onDone }: { pending: Pending; onDone: () => void }) {
  const { t } = useTranslation()
  const [text, setText] = useState(drafts.get(id) ?? '')
  const finish = useMutation(api.reviews.finish)
  const write = (next: string) => {
    drafts.set(id, next)
    setText(next)
  }
  const { save, state } = useSaving(async () => {
    await finish({ clientId: id, stepId: steps[0]?.id, text })
    drafts.delete(id)
    window.scrollTo(0, 0)
    // With more steps waiting, the next one is already on screen.
    if (steps.length < 2) onDone()
  })
  const isAllWell = text.trim() === '' && changes.length === 0

  return (
    <form
      className="flex flex-col gap-4 slab bg-panel p-5 md:p-8"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      {changes.length > 0 && (
        <>
          <h2 className="text-xl font-bold md:text-2xl">{t('review.changes')}</h2>
          <ChangeList changes={changes} />
        </>
      )}
      <label className="flex flex-col gap-2 text-xl font-bold md:text-2xl">
        {t('review.remarks')}
        <textarea
          rows={3}
          maxLength={MAX_REMARKS}
          value={text}
          onChange={(event) => write(event.target.value)}
          placeholder={isAllWell ? t('review.allWell') : undefined}
          className={`${INPUT} py-3 font-normal`}
        />
      </label>
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <Button type="submit" look="action" className="md:self-start" disabled={state === 'saving'}>
        {t(isAllWell ? 'review.finishWell' : 'review.finish')}
      </Button>
    </form>
  )
}
