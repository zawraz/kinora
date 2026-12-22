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
import { CircleAlert, ClipboardCheck, GripVertical, MessageCircle, type LucideIcon } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { Alert } from '../components/Alert'
import { Button } from '../components/Button'
import { Choice } from '../components/Choice'
import { clientPath, goTo, reviewPath } from '../lib/path'
import { useSaving } from '../lib/useSaving'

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
        onDragEnd={drop}
        accessibility={{ announcements, screenReaderInstructions: { draggable: t('home.moveHint') } }}
      >
        <SortableContext items={ids} strategy={rectSortingStrategy}>
          <ul className="grid gap-3 md:grid-cols-[repeat(auto-fill,minmax(20rem,1fr))] md:gap-4">
            {shown.map((client) => (
              <ClientCard key={client.id} client={client} span={span} canMove={clients.length > 1} />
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

/**
 * How a client is doing. The card turns yellow when there is no next training until the coach gives
 * them a new plan or fills the week, which is more urgent than a review.
 */
function ClientCard({ client, span, canMove }: { client: ClientSummary; span: Span; canMove: boolean }) {
  const { t } = useTranslation()
  const { id, step, steps, completed, completedThisWeek, skipped, all, toReview, newComments, hasPlan } = client
  const { isStepEmpty, isPeriodized, mesocycle } = client
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  const name = client.name ?? t('home.noName')
  const isOver = hasPlan && step === null
  const open = () => goTo(clientPath(id))

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative flex min-w-0 flex-col gap-3 slab p-4 md:p-5 ${isOver || isStepEmpty ? 'bg-card-warmup' : 'bg-card-a'} ${isDragging ? 'z-10 shadow-xl' : ''}`}
    >
      <div className="flex items-start gap-2">
        <button
          type="button"
          onClick={open}
          className={`min-h-11 min-w-0 flex-1 cursor-pointer rounded-xl px-1 text-left text-xl font-extrabold wrap-anywhere md:text-2xl ${FOCUS}`}
        >
          {name}
        </button>
        {canMove && (
          <button
            ref={setActivatorNodeRef}
            type="button"
            {...attributes}
            {...listeners}
            aria-label={t('home.move', { name })}
            className={`flex size-11 flex-none cursor-grab touch-none items-center justify-center rounded-xl hover:bg-ink/10 active:cursor-grabbing ${FOCUS}`}
          >
            <GripVertical aria-hidden className="size-6" />
          </button>
        )}
      </div>
      {(isOver || isStepEmpty || toReview > 0 || newComments > 0) && (
        <ul className="flex flex-wrap gap-2 px-1 font-semibold">
          {isOver && (
            <Sign icon={CircleAlert} look="bg-ink text-white">
              {t('home.needsPlan')}
            </Sign>
          )}
          {isStepEmpty && (
            <Sign icon={CircleAlert} look="bg-ink text-white">
              {t('home.emptyWeek')}
            </Sign>
          )}
          {toReview > 0 && (
            <Sign icon={ClipboardCheck} look="border-2 border-ink bg-white">
              {t('home.toReview', { number: toReview })}
            </Sign>
          )}
          {newComments > 0 && (
            <Sign icon={MessageCircle} look="border-2 border-ink bg-white">
              {t('home.newComments', { number: newComments })}
            </Sign>
          )}
        </ul>
      )}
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
      {completed > 0 && (
        <Button look={toReview > 0 ? 'action' : 'dark'} className="mt-auto min-h-12! py-2" aria-label={t('home.reviewOf', { name })} onClick={() => goTo(reviewPath(id))}>
          {t('home.review')}
        </Button>
      )}
    </li>
  )
}

function Sign({ icon: Icon, look, children }: { icon: LucideIcon; look: string; children: ReactNode }) {
  return (
    <li className={`flex items-center gap-2 rounded-xl px-3 py-1.5 ${look}`}>
      <Icon aria-hidden className="size-5 flex-none" />
      {children}
    </li>
  )
}

/** Switches what every card counts. */
export function SpanSwitch({ span, onChange }: { span: Span; onChange: (span: Span) => void }) {
  const { t } = useTranslation()
  const options = (['cycle', 'week'] as const).map((value) => ({ value, label: t(`home.spans.${value}`) }))
  return <Choice label={t('home.count')} options={options} value={span} onChange={onChange} />
}
