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
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { useMutation } from 'convex/react'
import type { FunctionReturnType } from 'convex/server'
import {
  CircleAlert,
  CircleCheck,
  CircleSlash,
  ClipboardCheck,
  GripVertical,
  MessageCircle,
  Pencil,
  Settings,
  Video,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { MAX_CARD_REMARKS } from '../../convex/model/comments'
import { MAX_CARD_RECORDINGS } from '../../convex/model/recordings'
import { Alert } from '../components/Alert'
import { BadgeLine, TipBadge } from '../components/Badge'
import { Button } from '../components/Button'
import { ChangeBadge } from '../components/ChangeBadge'
import { Choice } from '../components/Choice'
import { currentLanguage } from '../i18n'
import { formatWeek } from '../lib/dates'
import { upAndDownInOneColumn } from '../lib/dragging'
import { clientPath, goTo, recordingsPath, type ClientPageName } from '../lib/path'
import { remarkCount } from '../lib/remarks'
import { answerText } from '../lib/report'
import { REPORT_ICONS } from '../lib/reportIcons'
import { useOpenTip } from '../lib/useOpenTip'
import { useSaving } from '../lib/useSaving'
import { ClientSettings } from './ClientSettings'

type ClientSummary = FunctionReturnType<typeof api.coachings.board>[number]

/** A coach's clients as cards, and `last` as one more after them. The grip moves one: with a mouse, a finger, or space and the arrows. */
export function ClientCards({ clients, span, last }: { clients: ClientSummary[]; span: Span; last: ReactNode }) {
  const { t } = useTranslation()
  const arrange = useMutation(api.coachings.arrange)
  // Shown at once, until the server's order arrives.
  const [moved, setMoved] = useState<ClientSummary['id'][] | null>(null)
  const { save, state } = useSaving(async (clientIds: ClientSummary['id'][]) => {
    try {
      await arrange({ clientIds })
    } catch (error) {
      setMoved(null)
      throw error
    }
  })
  const serverOrder = clients.map(({ id }) => id).join()
  useEffect(() => setMoved(null), [serverOrder])
  const ids = moved ?? clients.map(({ id }) => id)
  const tips = useOpenTip()
  const shown = ids.flatMap((id) => clients.find((client) => client.id === id) ?? [])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const drop = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    const next = arrayMove(ids, ids.findIndex((id) => id === active.id), ids.findIndex((id) => id === over.id))
    setMoved(next)
    void save(next)
  }

  const nameOf = (id: unknown) => clients.find((client) => client.id === id)?.name ?? t('home.noName')
  const placeOf = (id: unknown) => ids.findIndex((each) => each === id) + 1
  const announcements: Announcements = {
    onDragStart: ({ active }) => t('home.moving', { name: nameOf(active.id), place: placeOf(active.id), all: ids.length }),
    onDragOver: ({ active, over }) =>
      over ? t('home.movedTo', { name: nameOf(active.id), place: placeOf(over.id), all: ids.length }) : undefined,
    onDragEnd: ({ active, over }) =>
      t('home.dropped', { name: nameOf(active.id), place: placeOf((over ?? active).id), all: ids.length }),
    onDragCancel: ({ active }) => t('home.moveCancelled', { name: nameOf(active.id) }),
  }

  return (
    <>
      {state === 'failed' && <Alert>{t('client.failed')}</Alert>}
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[upAndDownInOneColumn]}
        onDragEnd={drop}
        accessibility={{ announcements, screenReaderInstructions: { draggable: t('home.moveHint') } }}
      >
        <SortableContext items={ids} strategy={rectSortingStrategy}>
          <ul className="grid gap-3 md:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] md:gap-4">
            {shown.map((client) => (
              <ClientCard key={client.id} client={client} span={span} canMove={clients.length > 1} tips={tips} />
            ))}
            <li>{last}</li>
          </ul>
        </SortableContext>
      </DndContext>
    </>
  )
}

const FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action'

/** The span the cards count completed trainings in. */
export type Span = 'cycle' | 'week'

/** What a client's card can point out, most important first. Only the first one gets a button. */
const KINDS = ['remark', 'plan', 'noPlan', 'week', 'unsaved', 'review', 'recording', 'remarks'] as const
type Kind = (typeof KINDS)[number]

type CardBadge = { kind: Kind; icon: LucideIcon; label: string; tip: string; count?: number | string; isUrgent: boolean }

/** A part of a card that needs the coach's attention: the card itself stays white. */
const ATTENTION = 'border-2 border-ink bg-signal px-3 py-2.5'

/**
 * How a client is doing. A new remark comes first, with its words in yellow. Where there is nothing
 * to train until the coach gives them a plan or fills the week, which is more urgent than a review,
 * the part that says so is yellow. A click anywhere on the card opens the client, apart from its
 * badges, its grip and its button.
 */
function ClientCard({
  client,
  span,
  canMove,
  tips,
}: {
  client: ClientSummary
  span: Span
  canMove: boolean
  tips: ReturnType<typeof useOpenTip>
}) {
  const { t } = useTranslation()
  const { id, step, steps, completed, completedThisWeek, skipped, all, toReview, remarks, recordings, hasPlan } = client
  const { isStepEmpty, isUnsaved, isPeriodized, mesocycle } = client
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  const name = client.name ?? t('home.noName')
  const [isSetting, setIsSetting] = useState(false)
  const isOver = hasPlan && step === null
  const open = () => goTo(clientPath(id))

  const newCount = remarkCount(remarks.new, undefined, MAX_CARD_REMARKS)
  const currentCount = remarkCount(remarks.current, undefined, MAX_CARD_REMARKS)
  const recordingCount = remarkCount(recordings.new, undefined, MAX_CARD_RECORDINGS)

  const shown: Record<Kind, boolean> = {
    remark: remarks.new > 0,
    plan: isOver,
    noPlan: !hasPlan,
    week: isStepEmpty,
    unsaved: isUnsaved,
    review: toReview > 0,
    recording: recordings.new > 0,
    remarks: remarks.current > 0,
  }
  const badges = KINDS.filter((kind) => shown[kind]).map((kind): CardBadge => {
    switch (kind) {
      case 'remark':
        return { kind, icon: MessageCircle, label: t('remarks.newCount', { number: newCount }), tip: t('home.newRemarksTip'), count: newCount, isUrgent: true }
      case 'plan':
        return { kind, icon: CircleAlert, label: t('home.needsPlan'), tip: t('home.needsPlanTip'), isUrgent: true }
      case 'noPlan':
        return { kind, icon: CircleAlert, label: t('home.noPlan'), tip: t('home.noPlanTip'), isUrgent: true }
      case 'week':
        return { kind, icon: CircleAlert, label: t('home.emptyWeek'), tip: t('home.emptyWeekTip'), isUrgent: true }
      case 'unsaved':
        return { kind, icon: Pencil, label: t('home.unsaved'), tip: t('home.unsavedTip'), isUrgent: false }
      case 'review':
        return { kind, icon: ClipboardCheck, label: t('home.toReview', { number: toReview }), tip: t('home.toReviewTip'), count: toReview, isUrgent: false }
      case 'recording':
        return { kind, icon: Video, label: t('home.newRecordings', { number: recordingCount }), tip: t('home.newRecordingsTip'), count: recordingCount, isUrgent: false }
      case 'remarks':
        return { kind, icon: MessageCircle, label: t('remarks.currentCount', { number: currentCount }), tip: t('home.currentRemarksTip'), count: currentCount, isUrgent: false }
    }
  })
  const top = badges[0]?.kind
  const isUrgent = badges[0]?.isUrgent ?? false
  // Current remarks only wait to be settled: they never take the button.
  const action = top && top !== 'remarks' ? ACTIONS[top] : null
  const hasTip = badges.some(({ kind }) => tips.open === `${id}:${kind}`)

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative flex min-w-0 flex-col gap-3 slab p-4 hover:z-10 focus-within:z-10 md:p-5 bg-card-a md:hover:-translate-[3px] md:hover:shadow-[9px_9px_0_var(--color-ink)] ${isDragging ? 'z-10 shadow-xl' : ''} ${hasTip ? 'z-10' : ''}`}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={open}
          className={`min-h-11 min-w-0 cursor-pointer px-1 text-left text-xl font-extrabold wrap-anywhere after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:outline-3 focus-visible:after:outline-offset-3 focus-visible:after:outline-action md:text-2xl`}
        >
          {name}
        </button>
        <button
          type="button"
          aria-label={t('home.settings', { name })}
          onClick={() => setIsSetting(true)}
          className={`relative z-10 -my-2 -ml-1 flex size-11 flex-none cursor-pointer items-center justify-center hover:bg-ink/10 ${FOCUS}`}
        >
          <Settings aria-hidden className="size-5" />
        </button>
        <span className="flex-1" />
        {canMove && (
          <button
            ref={setActivatorNodeRef}
            type="button"
            {...attributes}
            {...listeners}
            aria-label={t('home.move', { name })}
            className={`relative z-10 -my-2 -mr-2 flex size-11 flex-none cursor-grab touch-none items-center justify-center hover:bg-ink/10 active:cursor-grabbing ${FOCUS}`}
          >
            <GripVertical aria-hidden className="size-6" />
          </button>
        )}
      </div>
      {badges.length > 0 && (
        <BadgeLine>
          {badges.map(({ kind, icon, label, tip, count, isUrgent }) => {
            const key = `${id}:${kind}`
            return (
              <TipBadge
                key={key}
                id={key}
                icon={icon}
                count={count}
                label={label}
                tip={tip}
                isDark={isUrgent}
                isOpen={tips.open === key}
                onToggle={() => tips.toggle(key)}
              />
            )
          })}
        </BadgeLine>
      )}
      {hasPlan ? (
        <div className={`flex flex-col gap-2 ${isOver || isStepEmpty ? ATTENTION : 'px-1'}`}>
          <p className="flex flex-wrap justify-between gap-x-4 text-lg">
            <span className="font-semibold">
              {isOver ? t('cycle.over') : t(isPeriodized ? 'cycle.week' : 'cycle.round', { number: step, all: steps })}
              {mesocycle && `, ${mesocycle}`}
            </span>
            <span className="flex items-center gap-3">
              {span === 'week' ? (
                <Figure icon={CircleCheck} says={t('home.doneThisWeek', { number: completedThisWeek })} shows={completedThisWeek} />
              ) : (
                <>
                  <Figure icon={CircleCheck} says={t('home.doneInCycle', { done: completed, all })} shows={t('home.doneOfAll', { done: completed, all })} />
                  {skipped > 0 && <Figure icon={CircleSlash} says={t('home.skipped', { number: skipped })} shows={skipped} />}
                </>
              )}
            </span>
          </p>
          {span === 'cycle' && (
            <div aria-hidden className="flex h-3.5 overflow-hidden border-2 border-ink bg-white">
              <span className="bg-action" style={{ width: `${(100 * completed) / all}%` }} />
              <span className="bg-grid" style={{ width: `${(100 * skipped) / all}%` }} />
            </div>
          )}
        </div>
      ) : (
        <p className={`text-lg font-semibold ${ATTENTION}`}>{t('home.noPlan')}</p>
      )}
      <CardReport report={client.report} />
      {remarks.newest !== null && (
        // Three lines are cut off inside the box, so that no fourth one shows in its padding.
        <div className={ATTENTION}>
          <span className="sr-only">{t('home.newestRemark')}</span>
          <p className="line-clamp-3 text-lg leading-snug font-semibold wrap-anywhere">
            {t('report.quoted', { text: remarks.newest })}
          </p>
        </div>
      )}
      {action && (
        <Button
          look={isUrgent ? 'dark' : 'quiet'}
          className={`relative z-10 mt-auto min-h-12! py-2 ${isUrgent ? '' : 'bg-signal!'}`}
          aria-label={t('home.actionOf', { action: t(action.label, { count: remarks.new }), name })}
          onClick={() =>
            goTo(
              top === 'recording' && recordings.newest
                ? recordingsPath(id, recordings.newest.exerciseId, recordings.newest.step)
                : clientPath(id, action.page),
            )
          }
        >
          {t(action.label, { count: remarks.new })}
        </Button>
      )}
      {isSetting && <ClientSettings clientId={id} name={client.name ?? ''} onClose={() => setIsSetting(false)} />}
    </li>
  )
}

/** The button for a card's most important badge, and where it leads. */
const ACTIONS = {
  remark: { label: 'home.actions.remarks', page: 'remarks' },
  plan: { label: 'home.actions.plan', page: 'plan' },
  noPlan: { label: 'home.actions.plan', page: 'plan' },
  week: { label: 'home.actions.week', page: 'plan' },
  unsaved: { label: 'home.actions.unsaved', page: 'plan' },
  review: { label: 'home.actions.review', page: 'review' },
  // At the exercise the newest one is of.
  recording: { label: 'home.actions.recording', page: 'plan' },
} as const satisfies Record<Exclude<Kind, 'remarks'>, { label: string; page: ClientPageName }>

/**
 * Two answers from the client's newest weekly report, with the week it is about. One that got worse
 * than in the week before is yellow. A click on their arrows goes through to the card.
 */
function CardReport({ report }: { report: ClientSummary['report'] }) {
  const { t } = useTranslation()
  const language = currentLanguage()
  if (!report) return <p className="px-1">{t('home.noReport')}</p>
  return (
    <div className="flex flex-col gap-1.5">
      <p className="px-1">{t('home.reportFor', { week: formatWeek(report.weekStart, language) })}</p>
      {/* Side by side only where the card has room for both, so that no word has to break inside. */}
      <dl className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2">
        {report.shown.map(({ name, change }) => {
          const Icon = REPORT_ICONS[name]
          return (
            <div
              key={name}
              className={`flex min-w-0 flex-col gap-0.5 border-2 border-ink px-2.5 py-2 ${change === 'worse' ? 'bg-signal' : 'bg-quiet'}`}
            >
              <dt className="flex min-h-6.5 items-center gap-1.5 text-sm">
                <Icon className="size-4.5 flex-none" />
                <span className="min-w-0 flex-1 wrap-anywhere">{t(`report.shortNames.${name}`)}</span>
                {change && (
                  <span className="pointer-events-none flex">
                    <ChangeBadge change={change} />
                  </span>
                )}
              </dt>
              <dd className="text-lg leading-tight font-bold wrap-anywhere">{answerText(name, report.answers, t, language)}</dd>
            </div>
          )
        })}
      </dl>
    </div>
  )
}

/** An icon with a figure beside it. A screen reader says `says`, which has the word for the icon. */
function Figure({ icon: Icon, says, shows }: { icon: LucideIcon; says: string; shows: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5 whitespace-nowrap">
      <Icon aria-hidden className="size-5 flex-none" />
      <span className="sr-only">{says}</span>
      <span aria-hidden>{shows}</span>
    </span>
  )
}

/** Switches what every card counts. */
export function SpanSwitch({ span, onChange }: { span: Span; onChange: (span: Span) => void }) {
  const { t } = useTranslation()
  const options = (['cycle', 'week'] as const).map((value) => ({ value, label: t(`home.spans.${value}`) }))
  return <Choice label={t('home.count')} options={options} value={span} onChange={onChange} />
}
