import { useMutation, useQuery } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import { ChevronDown, ChevronRight, CircleCheck, CircleSlash } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { MAX_REMARKS } from '../../convex/model/reviews'
import { Alert } from '../components/Alert'
import { BodyMap } from '../components/BodyMap'
import { Button } from '../components/Button'
import { Choice } from '../components/Choice'
import { Connecting } from '../components/Connecting'
import { Moving } from '../components/Moving'
import { Page, PageHeader } from '../components/Page'
import { ProgressChart } from '../components/ProgressChart'
import { QuantityName } from '../components/Quantity'
import { Runner } from '../components/Runner'
import { currentLanguage } from '../i18n'
import { formatDay, formatFullDay } from '../lib/dates'
import { clientPath, endurancePath, goBack, goTo, HOME } from '../lib/path'
import { hasTrainings } from '../lib/plan'
import { changeOf, nameOf, pointsOf, quantitiesOf } from '../lib/progress'
import { draftsByClient } from '../lib/unsaved'
import { useIsPhone } from '../lib/useIsPhone'
import { useSaving } from '../lib/useSaving'
import { useWhileHere } from '../lib/useWhileHere'
import { ChangeList } from './ChangeList'
import { ClientNotFound } from './client/ClientNotFound'
import { NewComments } from './client/Comments'
import { PreparedNotice } from './client/PreparedNotice'
import { DoneFacts } from './endurance/EnduranceBox'
import { NewPlan } from './NewPlan'
import { INPUT } from '../components/classes'
import { levelOf, setsInWords } from '../lib/bodyMap'

type Pending = NonNullable<FunctionReturnType<typeof api.reviews.pending>>

/** Half-written remarks for each client, so that a look at the plan doesn't lose them. */
const drafts = draftsByClient<string>((text) => text.trim() !== '')

/**
 * A coach goes over what a client has done and decides what comes next. It is about the oldest step
 * waiting, or about how things are going when there is none. After the last one the coach gets back to the
 * main screen, unless they left.
 */
export function Review({ clientId }: { clientId: string }) {
  const { t } = useTranslation()
  const pending = useQuery(api.reviews.pending, { clientId })
  const client = useQuery(api.trainings.ofClient, { clientId })
  // Here, as the form for a round goes with the round, which may be before the answer comes.
  const showTop = useWhileHere(() => window.scrollTo(0, 0))
  const leave = useWhileHere(() => goTo(HOME))
  const finished = (isLast: boolean) => {
    showTop()
    // With more steps waiting, the next one is already on screen.
    if (isLast) leave()
  }

  if (pending === undefined || client === undefined) return <Connecting />
  if (pending === null || client === null) return <ClientNotFound onBack={goBack} />
  const [step] = pending.steps
  const name = pending.name ?? t('home.noName')
  const hasPlan = hasTrainings(client)
  const isPreparing = client.draft !== null || client.next !== null

  return (
    <Page className="gap-8! md:gap-10!">
      <PageHeader
        title={name}
        text={
          step
            ? t(step.place.mesocycle === null ? 'review.step' : 'review.week', {
                ...step.place,
                day: formatFullDay(step.finishedOn, currentLanguage()),
              })
            : t('review.soFar')
        }
        more={pending.steps.length > 1 ? t('review.more', { number: pending.steps.length - 1 }) : undefined}
      />
      {step && <Decisions step={step} />}
      <NewComments clientId={pending.id} />
      <Progress pending={pending} />
      <Moving as="section" className="flex flex-col gap-4">
        <h2 className="text-2xl font-bold md:text-3xl">{t('review.whatNext')}</h2>
        {hasPlan && client.current === null && !isPreparing && (
          <p className="max-w-3xl rounded-2xl bg-card-warmup p-4 text-lg md:text-xl">{t('review.over')}</p>
        )}
        <PreparedNotice client={client} />
        {client.draft === null && <NewPlan clientId={pending.id} hasPlan={hasPlan} />}
        {hasPlan && (
          <Button look="quiet" className="md:self-start" onClick={() => goTo(clientPath(pending.id, 'plan'))}>
            {t('review.changePlan')}
          </Button>
        )}
      </Moving>
      <Finish key={step?.id} pending={pending} onDone={finished} />
    </Page>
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

const SPANS = ['step', 'cycle', 'program', 'ever'] as const
type Span = (typeof SPANS)[number]

/** What the client has done over the chosen time: numbers, body parts and a graph for each exercise. */
function Progress({ pending }: { pending: Pending }) {
  const { t } = useTranslation()
  const [span, setSpan] = useState<Span>('cycle')
  const from = { step: '', cycle: pending.cycleFrom, program: pending.programFrom, ever: '' }[span]
  const step = pending.steps[0]?.id ?? null
  const progress = useQuery(api.reviews.progress, { clientId: pending.id, from, ...(span === 'step' && { step }) })
  // The exercises whose graphs are open, the latest last. A phone has room for that one only.
  const [opened, setOpened] = useState<string[]>([])
  const isPhone = useIsPhone()
  const shown = isPhone ? opened.slice(-1) : opened
  const toggle = (id: string) =>
    setOpened(shown.includes(id) ? shown.filter((each) => each !== id) : isPhone ? [id] : [...shown, id])
  const setsOf = new Map(progress?.bodyParts.map(({ part, sets }) => [part, sets]))
  const parts = setsInWords(progress?.bodyParts ?? [], t)
  // What was done in the step is here whatever time is chosen.
  const hasEndurance = pending.endurance.length > 0 || !!progress?.hasEndurance
  const most = Math.max(...setsOf.values(), 1)

  return (
    <section className="flex flex-col gap-5">
      <h2 className="text-2xl font-bold md:text-3xl">{t('review.progress')}</h2>
      <Choice
        label={t('review.span')}
        options={SPANS.map((value) => ({ value, label: value === 'step' ? t(`cycle.this.${pending.kind}`) : t(`review.spans.${value}`) }))}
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
                label={parts ? t('review.mapLabel', { parts }) : t(hasEndurance ? 'review.noSets' : 'review.nothing')}
                // Next to the part worked most, whatever the time chosen: seven steps to the darkest.
                fillOf={(part) => levelOf(Math.ceil((7 * (setsOf.get(part) ?? 0)) / most))}
                className="h-56 md:h-72"
              />
            </div>
          </div>
          {progress.exercises.length === 0 && !hasEndurance ? (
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
              {pending.endurance.map((each) => (
                <EnduranceLine key={each.trainingId} clientId={pending.id} endurance={each} />
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

const LINE = 'px-4 py-3 md:px-5 md:py-4'

/** The endurance of a training in the step, which opens how it went while the training is in the plan. */
function EnduranceLine({
  clientId,
  endurance: { trainingId, step, name, isInPlan, done },
}: {
  clientId: Pending['id']
  endurance: Pending['endurance'][number]
}) {
  const line = (
    <span className="flex min-w-0 flex-col gap-1">
      <span className="flex items-center gap-2 text-lg md:text-xl">
        <Runner className="size-6 flex-none" />
        <span className="min-w-0 wrap-anywhere">{name}</span>
      </span>{' '}
      <span className="flex flex-wrap items-center gap-x-4 gap-y-1 font-sans text-base font-bold">
        <DoneFacts done={done} />
      </span>
    </span>
  )
  return (
    <li className="min-w-0 slab bg-quiet">
      <h3>
        {isInPlan ? (
          <button
            type="button"
            onClick={() => goTo(endurancePath({ clientId }, { step }, { id: trainingId, isDone: true }))}
            className={`flex w-full cursor-pointer items-center justify-between gap-4 text-left focus-visible:outline-3 focus-visible:outline-action ${LINE}`}
          >
            {line}
            <ChevronRight aria-hidden strokeWidth={2.5} className="size-6 flex-none" />
          </button>
        ) : (
          <span className={`block ${LINE}`}>{line}</span>
        )}
      </h3>
    </li>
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

  return (
    <li className="min-w-0 slab bg-quiet">
      <h3>
        {points.length > 1 ? (
          <button
            type="button"
            aria-expanded={isOpen}
            aria-controls={graphId}
            onClick={onToggle}
            className={`flex w-full cursor-pointer items-center justify-between gap-4 text-left focus-visible:outline-3 focus-visible:outline-action ${LINE}`}
          >
            {line}
            <ChevronDown aria-hidden strokeWidth={2.5} className={`size-6 flex-none motion-safe:transition-transform motion-safe:duration-(--time-close) motion-safe:ease-fade ${isOpen ? 'rotate-180' : ''}`} />
          </button>
        ) : (
          <span className={`block ${LINE}`}>{line}</span>
        )}
      </h3>
      <Moving id={graphId}>
        {isOpen && (
          <div className="px-4 pb-4 md:px-5 md:pb-5">
            <ProgressChart points={points} measure={exercise.measure} label="" isPreview className="h-28" />
          </div>
        )}
      </Moving>
    </li>
  )
}

/** The end of a review: what the client will be told, and a word from the coach if there is one. */
function Finish({ pending: { id, steps, changes }, onDone }: { pending: Pending; onDone: (isLast: boolean) => void }) {
  const { t } = useTranslation()
  const [text, setText] = useState(drafts.get(id) ?? '')
  const finish = useMutation(api.reviews.finish)
  const write = (next: string) => {
    drafts.set(id, next)
    setText(next)
  }
  const { save, state } = useSaving(async () => {
    // Before the answer: the form for the next round may be there first, with remarks of its own.
    drafts.delete(id)
    try {
      await finish({ clientId: id, stepId: steps[0]?.id, text })
    } catch (error) {
      if (!drafts.get(id)) drafts.set(id, text)
      throw error
    }
    onDone(steps.length < 2)
  })
  const isAllWell = text.trim() === '' && changes.length === 0

  return (
    <Moving
      as="form"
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
          // What would be typed meanwhile would be lost; `disabled` would lose the focus.
          readOnly={state === 'saving'}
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
    </Moving>
  )
}
