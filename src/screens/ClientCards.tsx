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
import { CircleAlert, ClipboardCheck, GripVertical, MessageCircle, Settings, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { Alert } from '../components/Alert'
import { Button } from '../components/Button'
import { Choice } from '../components/Choice'
import { upAndDownInOneColumn } from '../lib/dragging'
import { clientPath, goTo, reviewPath } from '../lib/path'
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
  // One badge's tooltip at a time, closed by a click anywhere else or by escape.
  const [tip, setTip] = useState<string | null>(null)
  useEffect(() => {
    if (tip === null) return
    const close = () => setTip(null)
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && close()
    document.addEventListener('click', close)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('click', close)
      document.removeEventListener('keydown', onKey)
    }
  }, [tip])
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
              <ClientCard key={client.id} client={client} span={span} canMove={clients.length > 1} tip={tip} onTip={setTip} />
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
const KINDS = ['plan', 'noPlan', 'week', 'review', 'comments'] as const
type Kind = (typeof KINDS)[number]

type Badge = { kind: Kind; icon: LucideIcon; label: string; tip: string; count?: number; isUrgent: boolean }

/**
 * How a client is doing. The card turns yellow when there is nothing to train until the coach gives
 * them a plan or fills the week, which is more urgent than a review. A click anywhere on it opens the
 * client, apart from its badges, its grip and its button.
 */
function ClientCard({
  client,
  span,
  canMove,
  tip,
  onTip,
}: {
  client: ClientSummary
  span: Span
  canMove: boolean
  tip: string | null
  onTip: (tip: string | null) => void
}) {
  const { t } = useTranslation()
  const { id, step, steps, completed, completedThisWeek, skipped, all, toReview, newComments, hasPlan } = client
  const { isStepEmpty, isPeriodized, mesocycle } = client
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  const name = client.name ?? t('home.noName')
  const [isSetting, setIsSetting] = useState(false)
  const isOver = hasPlan && step === null
  const open = () => goTo(clientPath(id))

  const shown: Record<Kind, boolean> = {
    plan: isOver,
    noPlan: !hasPlan,
    week: isStepEmpty,
    review: toReview > 0,
    comments: newComments > 0,
  }
  const badges = KINDS.filter((kind) => shown[kind]).map((kind): Badge => {
    switch (kind) {
      case 'plan':
        return { kind, icon: CircleAlert, label: t('home.needsPlan'), tip: t('home.needsPlanTip'), isUrgent: true }
      case 'noPlan':
        return { kind, icon: CircleAlert, label: t('home.noPlan'), tip: t('home.noPlanTip'), isUrgent: true }
      case 'week':
        return { kind, icon: CircleAlert, label: t('home.emptyWeek'), tip: t('home.emptyWeekTip'), isUrgent: true }
      case 'review':
        return { kind, icon: ClipboardCheck, label: t('home.toReview', { number: toReview }), tip: t('home.toReviewTip'), count: toReview, isUrgent: false }
      case 'comments':
        return { kind, icon: MessageCircle, label: t('home.newComments', { number: newComments }), tip: t('home.newCommentsTip'), count: newComments, isUrgent: false }
    }
  })
  const top = badges[0]?.kind
  const isUrgent = badges[0]?.isUrgent ?? false
  const action = top && ACTIONS[top]
  const hasTip = badges.some(({ kind }) => tip === `${id}:${kind}`)

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative flex min-w-0 flex-col gap-3 slab p-4 hover:z-10 focus-within:z-10 md:p-5 md:hover:-translate-[3px] md:hover:shadow-[9px_9px_0_var(--color-ink)] ${isUrgent ? 'bg-card-warmup' : 'bg-card-a'} ${isDragging ? 'z-10 shadow-xl' : ''} ${hasTip ? 'z-10' : ''}`}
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
        {badges.length > 0 && (
          <ul className="relative z-10 flex flex-none gap-1.5">
            {badges.map((badge) => {
              const key = `${id}:${badge.kind}`
              return <BadgeItem key={key} id={key} badge={badge} isOpen={tip === key} onToggle={() => onTip(tip === key ? null : key)} />
            })}
          </ul>
        )}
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
      {hasPlan ? (
        <div className="flex flex-col gap-2 px-1">
          <p className="flex flex-wrap justify-between gap-x-4 text-lg">
            <span className="font-semibold">
              {isOver ? t('cycle.over') : t(isPeriodized ? 'cycle.week' : 'cycle.round', { number: step, all: steps })}
              {mesocycle && `, ${mesocycle}`}
            </span>
            <span>
              {span === 'week'
                ? t('home.doneThisWeek', { number: completedThisWeek })
                : t('home.doneInCycle', { done: completed, all })}
            </span>
          </p>
          {span === 'cycle' && (
            <div aria-hidden className="flex h-3.5 overflow-hidden border-2 border-ink bg-white">
              <span className="bg-action" style={{ width: `${(100 * completed) / all}%` }} />
              <span className="bg-map-1" style={{ width: `${(100 * skipped) / all}%` }} />
            </div>
          )}
          {span === 'cycle' && skipped > 0 && <p>{t('home.skipped', { number: skipped })}</p>}
        </div>
      ) : (
        <p className="px-1 text-lg">{t('home.noPlan')}</p>
      )}
      {action && (
        <Button
          look={isUrgent ? 'dark' : 'quiet'}
          className={`relative z-10 mt-auto min-h-12! py-2 ${isUrgent ? '' : 'bg-signal!'}`}
          aria-label={t('home.actionOf', { action: t(action.label), name })}
          onClick={() => goTo(action.path(id))}
        >
          {t(action.label)}
        </Button>
      )}
      {isSetting && <ClientSettings clientId={id} name={client.name ?? ''} onClose={() => setIsSetting(false)} />}
    </li>
  )
}

/** The button for a card's most important badge, and where it leads. */
const ACTIONS = {
  plan: { label: 'home.actions.plan', path: clientPath },
  noPlan: { label: 'home.actions.plan', path: clientPath },
  week: { label: 'home.actions.week', path: clientPath },
  review: { label: 'home.actions.review', path: reviewPath },
  comments: { label: 'home.actions.comments', path: clientPath },
} as const satisfies Record<Kind, { label: string; path: (id: string) => string }>

/**
 * A small badge: an icon, with a count where there is one. A tap or a click shows what it means, and
 * so do hovering and keyboard focus where there is a pointer that hovers.
 */
function BadgeItem({ id, badge, isOpen, onToggle }: { id: string; badge: Badge; isOpen: boolean; onToggle: () => void }) {
  const { icon: Icon, label, tip, count, isUrgent } = badge
  const tipId = `tip-${id}`
  return (
    <li className="group/badge relative flex">
      <button
        type="button"
        aria-label={label}
        aria-describedby={tipId}
        aria-expanded={isOpen}
        onClick={(event) => {
          event.stopPropagation()
          onToggle()
        }}
        className={`relative flex h-6 min-w-6 cursor-pointer items-center justify-center gap-1 border-2 border-ink text-xs leading-none font-extrabold shadow-[2px_2px_0_var(--color-ink)] before:absolute before:-inset-2.5 before:content-[''] md:h-6.5 md:min-w-6.5 ${count === undefined ? '' : 'px-1.5'} ${isUrgent ? 'bg-ink text-white' : 'bg-white text-ink'} ${FOCUS}`}
      >
        <Icon aria-hidden strokeWidth={2.5} className="size-3.5 flex-none md:size-4" />
        {count !== undefined && <span aria-hidden>{count}</span>}
      </button>
      <span
        id={tipId}
        role="tooltip"
        className={`absolute top-full right-0 z-20 mt-2.5 w-58 bg-ink px-3 py-2.5 text-sm leading-snug text-white shadow-[4px_4px_0_var(--color-signal)] group-hover/badge:block group-has-[:focus-visible]/badge:block ${isOpen ? 'block' : 'hidden'}`}
      >
        <span aria-hidden className="absolute -top-1.5 right-2 size-3 rotate-45 bg-ink" />
        <strong className="relative block font-extrabold">{label}</strong>
        <span className="relative">{tip}</span>
      </span>
    </li>
  )
}

/** Switches what every card counts. */
export function SpanSwitch({ span, onChange }: { span: Span; onChange: (span: Span) => void }) {
  const { t } = useTranslation()
  const options = (['cycle', 'week'] as const).map((value) => ({ value, label: t(`home.spans.${value}`) }))
  return <Choice label={t('home.count')} options={options} value={span} onChange={onChange} />
}
