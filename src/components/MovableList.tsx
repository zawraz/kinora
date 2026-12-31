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
import { arrayMove, horizontalListSortingStrategy, SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { sidewaysOnly, upAndDownInOneColumn } from '../lib/dragging'

/**
 * Lets the exercises of a list, or the trainings in a row, be put in another order, by dragging or with the keyboard, which is said
 * to a screen reader. `children` is the list, with a `useSortable` item for each of the `ids`.
 */
export function MovableList<Id extends string>({
  ids,
  nameOf,
  onMove,
  isRow = false,
  children,
}: {
  ids: Id[]
  nameOf: (id: Id) => string
  /** Gets the new order. */
  onMove: (ids: Id[]) => void
  /** The trainings of a plan, side by side. */
  isRow?: boolean
  children: ReactNode
}) {
  const { t } = useTranslation()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const drop = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return
    onMove(arrayMove(ids, ids.indexOf(active.id as Id), ids.indexOf(over.id as Id)))
  }
  const name = (each: unknown) => (ids.includes(each as Id) ? nameOf(each as Id) : '')
  const placeOf = (each: unknown) => ids.indexOf(each as Id) + 1
  const all = ids.length
  const announcements: Announcements = {
    onDragStart: ({ active }) => t('home.moving', { name: name(active.id), place: placeOf(active.id), all }),
    onDragOver: ({ active, over }) => (over ? t('home.movedTo', { name: name(active.id), place: placeOf(over.id), all }) : undefined),
    onDragEnd: ({ active, over }) => t('home.dropped', { name: name(active.id), place: placeOf((over ?? active).id), all }),
    onDragCancel: ({ active }) => t('home.moveCancelled', { name: name(active.id) }),
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      modifiers={[isRow ? sidewaysOnly : upAndDownInOneColumn]}
      // A list only up and down: the handle sits by the edge of the deck, which would otherwise slide sideways.
      autoScroll={{ threshold: isRow ? { x: 0.2, y: 0 } : { x: 0, y: 0.2 } }}
      onDragEnd={drop}
      accessibility={{ announcements, screenReaderInstructions: { draggable: t(isRow ? 'client.moveTrainingHint' : 'client.moveHint') } }}
    >
      <SortableContext items={ids} strategy={isRow ? horizontalListSortingStrategy : verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </DndContext>
  )
}
