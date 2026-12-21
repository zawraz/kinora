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
import { GripVertical } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../convex/_generated/api'
import { Alert } from '../components/Alert'
import { clientPath, goTo } from '../lib/path'
import { useSaving } from '../lib/useSaving'

type ClientSummary = FunctionReturnType<typeof api.coachings.clients>[number]

/** A coach's clients as cards. The grip moves one: with a mouse, a finger, or space and the arrows. */
export function ClientCards({ clients }: { clients: ClientSummary[] }) {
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
          <ul className="grid gap-3 md:grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] md:gap-4">
            {shown.map((client) => (
              <ClientCard key={client.id} client={client} canMove={clients.length > 1} />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
    </>
  )
}

const FOCUS = 'focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-action'

function ClientCard({ client: { id, name }, canMove }: { client: ClientSummary; canMove: boolean }) {
  const { t } = useTranslation()
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  const shownName = name ?? t('home.noName')

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative flex items-start gap-2 rounded-3xl bg-card-a p-4 md:min-h-36 md:p-5 ${isDragging ? 'z-10 shadow-xl' : ''}`}
    >
      <button
        type="button"
        onClick={() => goTo(clientPath(id))}
        className={`min-h-11 min-w-0 flex-1 cursor-pointer rounded-xl px-1 text-left text-xl font-bold wrap-anywhere md:text-2xl ${FOCUS}`}
      >
        {shownName}
      </button>
      {canMove && (
        <button
          ref={setActivatorNodeRef}
          type="button"
          {...attributes}
          {...listeners}
          aria-label={t('home.move', { name: shownName })}
          className={`flex size-11 flex-none cursor-grab touch-none items-center justify-center rounded-xl hover:bg-white/50 active:cursor-grabbing ${FOCUS}`}
        >
          <GripVertical aria-hidden className="size-6" />
        </button>
      )}
    </li>
  )
}
