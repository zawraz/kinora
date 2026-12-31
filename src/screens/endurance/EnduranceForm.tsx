import { useMutation, useQuery } from 'convex/react'
import { ConvexError } from 'convex/values'
import { ChevronDown, X } from 'lucide-react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../../convex/_generated/api'
import { MAX_PARTS, plannedSeconds, type Part } from '../../../convex/model/endurance'
import { MAX_NAME } from '../../../convex/model/trainings'
import { ActionBar } from '../../components/ActionBar'
import { Alert } from '../../components/Alert'
import { Button } from '../../components/Button'
import { Choice } from '../../components/Choice'
import { ADD_BUTTON, BAR_BUTTON } from '../../components/classes'
import { EffortBlocks, EffortLegend } from '../../components/EffortBlocks'
import { EnduranceFact, LevelName } from '../../components/EnduranceFacts'
import { Field } from '../../components/Field'
import { Connecting } from '../../components/Connecting'
import { Moving } from '../../components/Moving'
import { Page, PageHeader } from '../../components/Page'
import { Remove } from '../../components/Remove'
import { amountOf, formatPulse, formatTime, headlineOf, mainLevel, partName, secondsAt } from '../../lib/endurance'
import { keepInSight } from '../../lib/keepInSight'
import { useMoves } from '../../lib/moves'
import { sameLastTime, type PartDraft } from '../../lib/partDrafts'
import { goBackOr, keepDraft, type EnduranceStart } from '../../lib/path'
import { isPrepared, type PlanView } from '../../lib/plan'
import type { Training } from '../../lib/progress'
import { useUnsaved } from '../../lib/unsaved'
import { useKeptDraft } from '../../lib/useKeptDraft'
import { usePartDrafts } from '../../lib/usePartDrafts'
import { useSaving } from '../../lib/useSaving'
import { useWhileHere } from '../../lib/useWhileHere'
import { PartFields } from './PartFields'
import { TestHint } from './TestHint'

type Props = {
  plan: PlanView
  /** The training to change; none for a new one. */
  training?: Training
  /** What a new one starts with. */
  start: EnduranceStart
  who: string
  home: string
}

/** The coach's form for an endurance training, new or from the plan. */
export function EnduranceForm(props: Props) {
  const { plan, training, start } = props
  // Read once: what is filled in stays, whatever the client does meanwhile.
  const asked = useQuery(api.endurance.last, training ? 'skip' : { plan: plan.of })
  const [last, setLast] = useState(asked)
  if (last === undefined && asked !== undefined) setLast(asked)
  if (!training && last === undefined) return <Connecting />

  const copied = start.isCopy ? last : null
  return (
    <Form
      {...props}
      initial={training ? training.endurance?.parts : copied?.parts}
      name={training?.name ?? start.name ?? copied?.name ?? ''}
      last={training ? training.endurance?.last?.planned : last?.parts}
      from={copied?.trainingId}
    />
  )
}

function Form({
  plan,
  training,
  who,
  home,
  initial,
  name: initialName,
  last,
  from,
}: Props & {
  initial: Part[] | undefined
  name: string
  /** The parts of the last time, marked on the rulers. */
  last: Part[] | undefined
  from: NonNullable<Training['id']> | undefined
}) {
  const { t } = useTranslation()
  const kept = useKeptDraft<{ name: string; drafts: PartDraft[] }>()
  const [name, setName] = useState(kept?.name ?? initialName)
  const create = useMutation(api.endurance.create)
  const update = useMutation(api.endurance.update)
  const remove = useMutation(api.trainings.remove)
  const leave = useWhileHere(() => goBackOr(home))
  const { save, state, problem, forget } = useSaving(
    async (parts: Part[]) => {
      if (training) await update({ id: training.id, name, parts })
      else await create({ plan: plan.of, name, step: plan.shown, parts, from })
      leave()
    },
    (error) => (error instanceof ConvexError && error.data?.code === 'INVALID_PARTS' ? t('endurance.tooLong') : null),
  )
  const parts = usePartDrafts(initial, kept?.drafts, forget)
  const { drafts, filled, main, open } = parts
  useUnsaved(parts.isChanged || name !== initialName)
  const place = plan.steps.findIndex(({ key }) => key === plan.shown)
  // Of what is being set, whether or not the part is complete.
  const test = <TestHint plan={plan} level={mainLevel(drafts)} onLeave={() => keepDraft({ name, drafts })} />
  const step = t(plan.cycle.kind === 'simple' ? 'cycle.round' : 'cycle.week', { number: place + 1, all: plan.steps.length })

  return (
    <Page>
      <PageHeader title={t('endurance.title')} text={isPrepared(plan) ? who : `${who}, ${step.toLowerCase()}`} backTo={home} />
      <form
        className="flex flex-col gap-6"
        onSubmit={(event) => {
          event.preventDefault()
          const ready = parts.finish()
          if (ready) void save(ready)
        }}
      >
        {/* What would be changed while it is being saved would be lost once it is. */}
        <Moving inert={state === 'saving'} className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-10">
          <Moving className="flex min-w-0 flex-1 flex-col gap-6">
            <Field
              label={t('client.trainingName')}
              value={name}
              onChange={(event) => {
                setName(event.target.value)
                forget()
              }}
              required
              pattern=".*\S.*"
              maxLength={MAX_NAME}
            />
            <ShapeChoice isIntervals={main.isIntervals} onChange={parts.setShape} />
            <Moving as="ol" className="flex flex-col gap-4">
              {drafts.map((draft) => (
                <PartCard
                  key={draft.key}
                  draft={draft}
                  last={sameLastTime(drafts, draft, last)}
                  tests={plan.tests}
                  isOpen={open === draft.key}
                  isUnfinished={parts.isUnfinished && open === draft.key}
                  takesFocus={parts.takesFocus}
                  onOpen={() => parts.openPart(draft.key)}
                  onChange={(fields) => parts.change(draft.key, fields)}
                  // Without a main part it is no training.
                  onRemove={
                    draft.role !== 'main' || drafts.filter(({ role }) => role === 'main').length > 1
                      ? () => parts.remove(draft.key)
                      : undefined
                  }
                />
              ))}
            </Moving>
            {drafts.length < MAX_PARTS && <AddPart drafts={drafts} onAdd={parts.add} />}
          </Moving>
          {filled.length > 0 ? <Overview parts={filled}>{test}</Overview> : <div className="slab bg-white p-4 empty:hidden md:p-5 lg:w-88 lg:flex-none">{test}</div>}
        </Moving>
        <ActionBar label={t('endurance.actions')}>
          {(problem || state === 'failed') && (
            <div className="basis-full">
              <Alert>{problem ?? t('client.failed')}</Alert>
            </div>
          )}
          <Button type="submit" look="action" className={`flex-1 md:flex-none ${BAR_BUTTON}`} disabled={state === 'saving'}>
            {t(training ? 'client.save' : 'endurance.addToPlan')}
          </Button>
          <Button look="quiet" className={`flex-1 md:flex-none ${BAR_BUTTON}`} onClick={() => goBackOr(home)}>
            {t('client.cancel')}
          </Button>
          {training && (
            <Remove
              inBar
              label={t('client.removeTraining')}
              warning={t('endurance.removeTrainingWarning')}
              onRemove={async () => {
                await remove({ id: training.id })
                leave()
              }}
            />
          )}
        </ActionBar>
      </form>
    </Page>
  )
}

/** Whether the main part is steady or intervals. */
export function ShapeChoice({ isIntervals, onChange }: { isIntervals: boolean; onChange: (isIntervals: boolean) => void }) {
  const { t } = useTranslation()
  return (
    <Choice
      label={t('endurance.shape')}
      options={(['steady', 'intervals'] as const).map((value) => ({ value, label: t(`endurance.shapes.${value}`) }))}
      value={isIntervals ? 'intervals' : 'steady'}
      onChange={(value) => onChange(value === 'intervals')}
    />
  )
}

/** One part: its numbers in short, or all there is to set while it is the open one. */
function PartCard({
  draft,
  last,
  tests,
  isOpen,
  isUnfinished,
  takesFocus,
  onOpen,
  onChange,
  onRemove,
}: {
  draft: PartDraft
  last: Part | undefined
  tests: PlanView['tests']
  isOpen: boolean
  isUnfinished: boolean
  /** Whether it gets the keyboard focus once it opens. */
  takesFocus: boolean
  onOpen: () => void
  onChange: (fields: Partial<PartDraft>) => void
  onRemove?: () => void
}) {
  const { t } = useTranslation()
  const heading = useRef<HTMLHeadingElement>(null)
  const id = useId()
  const { role, level, isIntervals, steadySeconds, intervalSeconds, count, from, to } = draft
  const shape = { count: count ?? 0, restSeconds: 0, rest: 'walk' as const }
  const name = partName({ role, intervals: isIntervals ? shape : undefined }, t)
  useEffect(() => {
    if (!isOpen || !takesFocus) return
    heading.current!.focus({ preventScroll: true })
    keepInSight(heading.current!, { bringBack: true })
  }, [isOpen, takesFocus])

  if (!isOpen) {
    const amount = isIntervals
      ? count !== null && intervalSeconds !== null && amountOf({ seconds: intervalSeconds, intervals: shape })
      : steadySeconds !== null && formatTime(steadySeconds)
    return (
      <Moving as="li" className="slab bg-panel">
        <button
          type="button"
          aria-expanded={false}
          onClick={onOpen}
          className="flex w-full cursor-pointer items-center justify-between gap-3 p-4 text-left focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action md:px-5"
        >
          <span className="flex min-w-0 flex-col gap-1">
            <strong className="text-lg font-bold md:text-xl">{name}</strong>
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1 text-lg">
              <EnduranceFact what="time">{amount || '–'}</EnduranceFact>
              <LevelName level={level} />
              {from !== null && to !== null && <EnduranceFact what="pulse">{formatPulse({ from, to }, t)}</EnduranceFact>}
            </span>
          </span>
          <ChevronDown aria-hidden className="size-6 flex-none" />
        </button>
      </Moving>
    )
  }
  return (
    <Moving as="li" aria-labelledby={id} className="flex flex-col gap-4 slab bg-panel p-4 md:p-5">
      <div className="flex min-h-12 items-center justify-between gap-3">
        <h2 ref={heading} id={id} tabIndex={-1} className="min-w-0 scroll-mt-[calc(var(--spacing-header)+1.5rem)] text-xl font-extrabold outline-none md:text-2xl">
          {name}
        </h2>
        {onRemove && (
          <button
            type="button"
            aria-label={t('endurance.removePart', { name })}
            onClick={onRemove}
            className="flex size-12 flex-none cursor-pointer items-center justify-center border-2 border-ink bg-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-action"
          >
            <X aria-hidden className="size-5" />
          </button>
        )}
      </div>
      <PartFields draft={draft} last={last} isUnfinished={isUnfinished} tests={tests} onChange={onChange} />
    </Moving>
  )
}

/** Adds a part; which one is asked in the button's place. There is one warm-up and one cool-down. */
function AddPart({ drafts, onAdd }: { drafts: PartDraft[]; onAdd: (role: Part['role'], isIntervals?: boolean) => void }) {
  const { t } = useTranslation()
  const [isAsking, setIsAsking] = useState(false)
  const move = useMoves()
  const ask = (isAsking: boolean) => {
    move()
    setIsAsking(isAsking)
  }
  const first = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (isAsking) first.current?.focus()
  }, [isAsking])
  if (!isAsking) {
    return (
      <button type="button" onClick={() => ask(true)} className={ADD_BUTTON}>
        {t('endurance.addPart')}
      </button>
    )
  }
  const has = (role: Part['role']) => drafts.some((draft) => draft.role === role)
  const kinds = [
    ...(has('warmUp') ? [] : [{ role: 'warmUp' as const, isIntervals: false }]),
    { role: 'main' as const, isIntervals: false },
    { role: 'main' as const, isIntervals: true },
    ...(has('coolDown') ? [] : [{ role: 'coolDown' as const, isIntervals: false }]),
  ]
  return (
    <div
      role="group"
      aria-label={t('endurance.addPart')}
      onKeyDown={(event) => event.key === 'Escape' && ask(false)}
      className="grid grid-cols-2 gap-2"
    >
      {kinds.map(({ role, isIntervals }, index) => (
        <button
          key={`${role}-${isIntervals}`}
          ref={index === 0 ? first : undefined}
          type="button"
          onClick={() => {
            ask(false)
            onAdd(role, isIntervals)
          }}
          className={ADD_BUTTON}
        >
          {t(`endurance.roles.${role !== 'main' ? role : isIntervals ? 'intervals' : 'steady'}`)}
        </button>
      ))}
    </div>
  )
}

/** The training so far: its blocks, how long it is, and how long at the level it is for. */
function Overview({ parts, children }: { parts: Part[]; children: ReactNode }) {
  const { t } = useTranslation()
  const level = mainLevel(parts)
  return (
    <section className="flex flex-col gap-4 slab bg-white p-4 md:p-5 lg:w-88 lg:flex-none">
      <h2 className="text-xl font-extrabold md:text-2xl">{headlineOf(parts, t) || t('endurance.title')}</h2>
      <EffortBlocks parts={parts} className="h-28 md:h-36" />
      <EffortLegend />
      <dl className="grid grid-cols-2 gap-3">
        {[
          { label: t('endurance.inAll'), seconds: plannedSeconds(parts) },
          { label: t(`endurance.atLevel.${level}`), seconds: secondsAt(parts, level) },
        ].map(({ label, seconds }) => (
          <div key={label} className="flex flex-col-reverse justify-end bg-panel px-3 py-2.5 md:px-4">
            <dt>{label}</dt>
            <dd className="text-2xl font-extrabold">{formatTime(seconds)}</dd>
          </div>
        ))}
      </dl>
      {children}
    </section>
  )
}
